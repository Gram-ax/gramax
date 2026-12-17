// biome-ignore-all lint/style/useNamingConvention: the regression drives the existing private commit lifecycle
import { Level } from "@ext/loggers/opentelemetry";
import { trace } from "@opentelemetry/api";
import { BuiltCatalogs } from "./BuiltCatalogs";
import { ModulithService } from "./ModulithService";
import type { WorkspaceState } from "./WorkspaceState";

const deferred = () => {
	let resolve: () => void;
	let reject: (error: Error) => void;
	const promise = new Promise<void>((done, fail) => {
		resolve = done;
		reject = fail;
	});
	return { promise, resolve: () => resolve(), reject: (error: Error) => reject(error) };
};

const fixture = () => {
	const first = deferred();
	const second = deferred();
	const saved: string[][] = [];
	const builtCatalogs = new BuiltCatalogs({
		exists: async () => false,
		read: async () => "",
		write: async (_path, content) => {
			saved.push(JSON.parse(content.toString()));
		},
	});
	const commit = jest
		.fn()
		.mockImplementationOnce(() => first.promise)
		.mockImplementationOnce(() => second.promise);
	const workspace = {
		path: () => "/ws",
		getFileProvider: () => ({}),
		getContextlessCatalog: async (name: string) => ({
			name,
			props: {},
			behavior: {},
			deref: { scan: { complete: true } },
			getItems: () => [],
		}),
	};
	const service = new ModulithService({
		localClient: { commit },
		builtCatalogs,
		wm: { current: () => workspace },
	} as never);
	const lifecycle = service as unknown as {
		_flushCommitClient(): Promise<void>;
		_beginUpdate(): void;
		_endUpdate(): void;
		_getOrCreateState(workspace: unknown): Promise<WorkspaceState>;
		_updateCatalogSearchArticles(): Promise<void>;
		_updateSearchArticles(): Promise<{ incomplete: boolean }>;
	};
	const settle = () => service.waitForQuiescence();
	return { first, second, saved, builtCatalogs, commit, lifecycle, settle, service, workspace };
};

const catalogFixture = () => {
	const f = fixture();
	const started = deferred();
	const updated = deferred();
	jest.spyOn(f.lifecycle, "_updateCatalogSearchArticles").mockResolvedValue();
	const updateArticles = jest.spyOn(f.lifecycle, "_updateSearchArticles").mockImplementation(async () => {
		started.resolve();
		await updated.promise;
		return { incomplete: false };
	});
	return { ...f, started, updated, updateArticles };
};

describe("Search measurement quiescence", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		jest.clearAllTimers();
		jest.useRealTimers();
	});

	test("waits for an in-flight commit and the update completed during it", async () => {
		const f = fixture();
		f.builtCatalogs.mark("/ws", "before");
		const current = f.lifecycle._flushCommitClient();
		let settled = false;
		const barrier = f.settle().then(() => {
			settled = true;
		});
		await Promise.resolve();
		expect(settled).toBe(false);
		f.lifecycle._beginUpdate();
		f.builtCatalogs.mark("/ws", "during");
		f.lifecycle._endUpdate();
		f.first.resolve();
		await current;
		await Promise.resolve();
		expect(settled).toBe(false);
		expect(f.saved).toEqual([["/ws\nbefore"]]);
		f.second.resolve();
		await barrier;
		expect(f.commit).toHaveBeenCalledTimes(2);
		expect(f.saved.at(-1)).toEqual(["/ws\nbefore", "/ws\nduring"]);
	});

	test("propagates a commit failure to the barrier", async () => {
		const f = fixture();
		const current = f.lifecycle._flushCommitClient();
		const currentFailure = expect(current).rejects.toThrow("commit failed");
		const barrierFailure = expect(f.settle()).rejects.toThrow("commit failed");
		f.first.reject(new Error("commit failed"));
		await Promise.all([currentFailure, barrierFailure]);
		expect(f.saved).toEqual([]);
	});

	test("shares the barrier and waits for active updates before committing", async () => {
		const f = fixture();
		f.lifecycle._beginUpdate();
		const barrier = f.settle();
		expect(f.settle()).toBe(barrier);
		await Promise.resolve();
		expect(f.commit).not.toHaveBeenCalled();
		f.builtCatalogs.mark("/ws", "updated");
		f.lifecycle._endUpdate();
		f.first.resolve();
		await barrier;
		expect(f.saved).toEqual([["/ws\nupdated"]]);
	});

	test.each(["disabled", "emitted", "suppressed"])(
		"persists catalog completion before quiescence with %s tracing",
		async (tracing) => {
			const originalOtel = globalThis.otel;
			globalThis.otel = {
				...originalOtel,
				registered: tracing !== "disabled",
				tracerApi: trace.getTracer("search-quiescence-test"),
				logLevel: tracing === "suppressed" ? Level.Important : Level.Commands,
			};
			try {
				const f = catalogFixture();
				f.builtCatalogs.mark("/ws", "before");
				const updating = f.service.updateCatalog("docs");
				await f.started.promise;
				const barrier = f.settle();
				expect(f.commit).not.toHaveBeenCalled();
				f.updated.resolve();
				f.first.resolve();
				await barrier;
				await updating;
				expect(f.saved).toEqual([["/ws\nbefore", "/ws\ndocs"]]);
				expect(f.commit).toHaveBeenCalledTimes(1);
				expect(jest.getTimerCount()).toBe(0);
			} finally {
				globalThis.otel = originalOtel;
			}
		},
	);

	test("releases catalog tracking and the lock after an update fails", async () => {
		const f = catalogFixture();
		const state = await f.lifecycle._getOrCreateState(f.workspace);
		const begin = jest.spyOn(f.lifecycle, "_beginUpdate");
		const end = jest.spyOn(f.lifecycle, "_endUpdate");
		const updating = f.service.updateCatalog("docs");
		const failure = expect(updating).rejects.toThrow("update failed");
		await f.started.promise;
		const barrier = f.settle();
		f.updated.reject(new Error("update failed"));
		f.first.resolve();
		await Promise.all([failure, barrier]);
		expect(begin).toHaveBeenCalledTimes(1);
		expect(end).toHaveBeenCalledTimes(1);
		expect(state.getSearchHealth(["docs"])).toEqual({ phase: "failed" });
		expect(await f.builtCatalogs.has("/ws", "docs")).toBe(false);
		f.updateArticles.mockResolvedValue({ incomplete: false });
		await f.service.updateCatalog("docs");
		f.second.resolve();
		await f.settle();
		expect(begin).toHaveBeenCalledTimes(2);
		expect(end).toHaveBeenCalledTimes(2);
		expect(f.saved).toEqual([["/ws\ndocs"]]);
		expect(jest.getTimerCount()).toBe(0);
	});

	test("leaves tracking untouched when the catalog lock declines an update", async () => {
		const f = catalogFixture();
		const state = await f.lifecycle._getOrCreateState(f.workspace);
		jest.spyOn(state, "startCatalogIndexing").mockResolvedValueOnce(null);
		const begin = jest.spyOn(f.lifecycle, "_beginUpdate");
		const end = jest.spyOn(f.lifecycle, "_endUpdate");
		await f.service.updateCatalog("docs");
		expect(begin).not.toHaveBeenCalled();
		expect(end).not.toHaveBeenCalled();
		expect(f.updateArticles).not.toHaveBeenCalled();
		expect(await f.builtCatalogs.has("/ws", "docs")).toBe(false);
		expect(f.commit).not.toHaveBeenCalled();
		expect(jest.getTimerCount()).toBe(0);
	});

	test("waits for every concurrent catalog completion before saving their markers", async () => {
		const f = catalogFixture();
		const otherStarted = deferred();
		const otherUpdated = deferred();
		const updating = f.service.updateCatalog("docs");
		await f.started.promise;
		f.updateArticles.mockImplementationOnce(async () => {
			otherStarted.resolve();
			await otherUpdated.promise;
			return { incomplete: false };
		});
		const updatingOther = f.service.updateCatalog("other");
		await otherStarted.promise;
		const barrier = f.settle();
		f.updated.resolve();
		await updating;
		expect(f.commit).not.toHaveBeenCalled();
		otherUpdated.resolve();
		f.first.resolve();
		await barrier;
		await updatingOther;
		expect(f.saved).toEqual([["/ws\ndocs", "/ws\nother"]]);
		expect(f.commit).toHaveBeenCalledTimes(1);
		expect(jest.getTimerCount()).toBe(0);
	});
});
