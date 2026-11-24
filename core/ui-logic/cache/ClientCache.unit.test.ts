import { emitApiEvent } from "@core-ui/hooks/useApi";
import BranchUpdaterService, {
	type OnBranchUpdateListener,
} from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import type GitBranchData from "@ext/git/core/GitBranch/model/GitBranchData";
import { expect } from "@jest/globals";
import { act, render, waitFor } from "@testing-library/react";
import { createElement } from "react";
import * as clientCacheModule from "./ClientCache";
import ClientCache, { ClientCacheZone, clientCache } from "./ClientCache";

describe("ClientCache", () => {
	afterEach(() => {
		clientCache.clear();
		jest.restoreAllMocks();
	});

	it("quiz users zone keeps a result and is cleared with the rest", async () => {
		const cache = new ClientCache();
		await cache.getOrCreate(ClientCacheZone.QuizUsers, "ива", async () => ["u"]);
		expect(cache.get(ClientCacheZone.QuizUsers, "ива")).toEqual(["u"]);
		cache.clear();
		expect(cache.get(ClientCacheZone.QuizUsers, "ива")).toBeUndefined();
	});

	it("stores resolved values for synchronous reads", async () => {
		const cache = new ClientCache();

		await expect(cache.getOrCreate(ClientCacheZone.ViewRenderData, "view", async () => "content")).resolves.toBe(
			"content",
		);

		expect(cache.get<string>(ClientCacheZone.ViewRenderData, "view")).toBe("content");
	});

	it("shares one in-flight load between concurrent callers", async () => {
		const cache = new ClientCache();
		let resolve: (value: string) => void;
		let loads = 0;
		const load = () => {
			loads++;
			return new Promise<string>((done) => {
				resolve = done;
			});
		};

		const first = cache.getOrCreate(ClientCacheZone.ViewRenderData, "view", load);
		const second = cache.getOrCreate(ClientCacheZone.ViewRenderData, "view", load);

		expect(loads).toBe(1);
		resolve!("content");
		await expect(Promise.all([first, second])).resolves.toEqual(["content", "content"]);
	});

	it("removes a rejected load so the next caller can retry", async () => {
		const cache = new ClientCache();
		let loads = 0;

		await expect(
			cache.getOrCreate(ClientCacheZone.ViewRenderData, "view", async () => {
				loads++;
				throw new Error("failed");
			}),
		).rejects.toThrow("failed");

		await expect(
			cache.getOrCreate(ClientCacheZone.ViewRenderData, "view", async () => {
				loads++;
				return "recovered";
			}),
		).resolves.toBe("recovered");
		expect(loads).toBe(2);
	});

	it("evicts the least recently used entry and expires entries by TTL", async () => {
		const cache = new ClientCache({ viewRenderData: 2 }, { viewRenderData: 10 });

		await cache.getOrCreate(ClientCacheZone.ViewRenderData, "first", async () => "first");
		await cache.getOrCreate(ClientCacheZone.ViewRenderData, "second", async () => "second");
		expect(cache.get<string>(ClientCacheZone.ViewRenderData, "first")).toBe("first");
		await cache.getOrCreate(ClientCacheZone.ViewRenderData, "third", async () => "third");

		expect(cache.get<string>(ClientCacheZone.ViewRenderData, "second")).toBe(undefined);
		await new Promise((resolve) => setTimeout(resolve, 25));
		expect(cache.get<string>(ClientCacheZone.ViewRenderData, "first")).toBe(undefined);
	});

	it("can clear one cache zone", async () => {
		const cache = new ClientCache();
		await cache.getOrCreate(ClientCacheZone.ViewRenderData, "view", async () => "content");

		cache.clear(ClientCacheZone.ViewRenderData);

		expect(cache.get<string>(ClientCacheZone.ViewRenderData, "view")).toBe(undefined);
	});

	describe("catalog logos", () => {
		const revokeObjectUrl = jest.fn<void, [string]>();

		beforeEach(() => {
			revokeObjectUrl.mockReset();
			globalThis.URL.revokeObjectURL = revokeObjectUrl;
		});

		it("revokes the blob URL of a logo that leaves the cache", async () => {
			const cache = new ClientCache({ catalogLogo: 1 });
			await cache.getOrCreate(ClientCacheZone.CatalogLogo, "evicted", async () => ({ src: "blob:evicted" }));
			await cache.getOrCreate(ClientCacheZone.CatalogLogo, "cleared", async () => ({ src: "blob:cleared" }));
			expect(revokeObjectUrl.mock.calls).toEqual([["blob:evicted"]]);

			cache.clear();

			expect(revokeObjectUrl.mock.calls).toEqual([["blob:evicted"], ["blob:cleared"]]);
		});

		it("revokes a logo that finished loading after its entry was cleared", async () => {
			const cache = new ClientCache();
			let resolve: (logo: { src: string }) => void;
			const loading = cache.getOrCreate(
				ClientCacheZone.CatalogLogo,
				"late",
				() =>
					new Promise<{ src: string }>((done) => {
						resolve = done;
					}),
			);

			cache.clear();
			resolve!({ src: "blob:late" });
			await loading;

			expect(revokeObjectUrl).toHaveBeenCalledWith("blob:late");
			expect(cache.get(ClientCacheZone.CatalogLogo, "late")).toBe(undefined);
		});

		it("leaves icon and emoji logos alone", async () => {
			const cache = new ClientCache();
			await cache.getOrCreate(ClientCacheZone.CatalogLogo, "emoji", async () => ({ emoji: "🚀" }));
			await cache.getOrCreate(ClientCacheZone.CatalogLogo, "missing", async () => null);

			cache.clear();

			expect(revokeObjectUrl).not.toHaveBeenCalled();
		});
	});

	const mountInvalidationService = () => {
		const { clientCacheInvalidationService } = clientCacheModule as typeof clientCacheModule & {
			clientCacheInvalidationService: {
				Init: ({
					children,
				}: {
					children: ReturnType<typeof createElement>;
				}) => ReturnType<typeof createElement>;
			};
		};
		return render(
			createElement(
				clientCacheInvalidationService.Init.bind(clientCacheInvalidationService),
				null,
				createElement("div"),
			),
		);
	};

	it.each([
		"article/property/update",
		"article/property/set",
		"article/property/move",
		"item/updateProps",
		"versionControl/discard",
		"workspace/switch",
	])("invalidates view data after %s completes", async (command) => {
		const clear = jest.spyOn(clientCache, "clear");
		await clientCache.getOrCreate(ClientCacheZone.ViewRenderData, "view", async () => "content");
		const view = mountInvalidationService();

		act(() => emitApiEvent("on-did-command", { command, args: {}, result: null }));

		await waitFor(() => expect(clientCache.get(ClientCacheZone.ViewRenderData, "view")).toBe(undefined));
		expect(clear).toHaveBeenCalledWith();
		view.unmount();
	});

	it.each([
		"article/updateContent",
		"catalog/reformat",
		"catalog/setSyntax",
		"catalog/views/applyTemp",
		"comments/update",
		"versionControl/addAll",
	])("keeps view data after unrelated mutation %s", async (command) => {
		await clientCache.getOrCreate(ClientCacheZone.ViewRenderData, "view", async () => "content");
		const view = mountInvalidationService();

		act(() => emitApiEvent("on-did-command", { command, args: {}, result: null }));

		await waitFor(() => expect(clientCache.get(ClientCacheZone.ViewRenderData, "view")).toBe("content"));
		view.unmount();
	});

	it("invalidates view data after a branch checkout", async () => {
		let branchListener: OnBranchUpdateListener;
		const clear = jest.spyOn(clientCache, "clear");
		const main = { name: "main", lastCommitOid: "main-oid" } as GitBranchData;
		const feature = { name: "feature", lastCommitOid: "feature-oid" } as GitBranchData;
		jest.spyOn(BranchUpdaterService, "addListener").mockImplementation((listener) => {
			branchListener = listener;
		});
		await clientCache.getOrCreate(ClientCacheZone.ViewRenderData, "view", async () => "content");
		const view = mountInvalidationService();

		act(() => void branchListener!(main, OnBranchUpdateCaller.Init));
		act(() => void branchListener!(main, OnBranchUpdateCaller.Checkout));
		expect(clientCache.get(ClientCacheZone.ViewRenderData, "view")).toBe("content");

		act(() => void branchListener!(feature, OnBranchUpdateCaller.Checkout));

		await waitFor(() => expect(clientCache.get(ClientCacheZone.ViewRenderData, "view")).toBe(undefined));
		expect(clear).toHaveBeenCalledWith();
		view.unmount();
	});

	it("invalidates view data only when sync changes the checked out version", async () => {
		const clear = jest.spyOn(clientCache, "clear");
		await clientCache.getOrCreate(ClientCacheZone.ViewRenderData, "view", async () => "content");
		const view = mountInvalidationService();

		act(() => SyncService.events.emitSync("finish", { syncData: { isVersionChanged: false } as never }));
		expect(clientCache.get(ClientCacheZone.ViewRenderData, "view")).toBe("content");

		act(() => SyncService.events.emitSync("finish", { syncData: { isVersionChanged: true } as never }));

		await waitFor(() => expect(clientCache.get(ClientCacheZone.ViewRenderData, "view")).toBe(undefined));
		expect(clear).toHaveBeenCalledWith();
		view.unmount();
	});
});
