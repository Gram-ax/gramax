import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { readAvailableCatalogs, writeAvailableCatalogs } from "@ext/enterprise/utils/availableCatalogsCache";
import { useAvailableCatalogsStore } from "./availableCatalogsStore";

jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));

const answer = (changed: boolean) =>
	({ ok: true, json: async () => ({ status: "ok", changed }) }) as unknown as FetchResponse<unknown>;

const load = (options?: Parameters<ReturnType<typeof useAvailableCatalogsStore.getState>["load"]>[1]) =>
	useAvailableCatalogsStore.getState().load(new ApiUrlCreator(""), options);

describe("useAvailableCatalogsStore.load", () => {
	beforeEach(() => {
		useAvailableCatalogsStore.setState({ status: "idle", isRequestPending: false, contextKey: undefined });
		jest.mocked(refreshPage).mockReset();
	});

	afterEach(() => jest.restoreAllMocks());

	it("tells whether the list changed and leaves the page to a caller that refreshes it itself", async () => {
		jest.spyOn(FetchService, "fetch").mockResolvedValue(answer(true));
		await expect(load({ refreshPage: false })).resolves.toBe(true);
		expect(refreshPage).not.toHaveBeenCalled();
		expect(useAvailableCatalogsStore.getState().status).toBe("ok");
	});

	it("does not stay loading when the page refresh fails", async () => {
		jest.spyOn(FetchService, "fetch").mockResolvedValue(answer(true));
		jest.mocked(refreshPage).mockImplementation(() => {
			throw new Error("page failed");
		});
		await expect(load()).rejects.toThrow("page failed");
		expect(useAvailableCatalogsStore.getState().status).not.toBe("loading");
		expect(useAvailableCatalogsStore.getState().isRequestPending).toBe(false);
	});

	it("loads again when asked during a load", async () => {
		let release: (res: FetchResponse<unknown>) => void = () => {};
		const fetch = jest
			.spyOn(FetchService, "fetch")
			.mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
			.mockResolvedValue(answer(false));
		const first = load();
		await expect(load()).resolves.toBe(false);
		release(answer(false));
		await first;
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it.each(["idle", "error"] as const)("shows a foreground load after %s", async (status) => {
		useAvailableCatalogsStore.setState({ status });
		let release: (res: FetchResponse<unknown>) => void;
		jest.spyOn(FetchService, "fetch").mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
		const pending = load();

		expect(useAvailableCatalogsStore.getState().status).toBe("loading");
		expect(useAvailableCatalogsStore.getState().isRequestPending).toBe(true);
		release(answer(false));
		await pending;
		expect(useAvailableCatalogsStore.getState().status).toBe("ok");
		expect(useAvailableCatalogsStore.getState().isRequestPending).toBe(false);
	});

	it("keeps a background update out of the visible status and leaves the page refresh to GES events", async () => {
		useAvailableCatalogsStore.setState({ status: "ok" });
		const statuses: string[] = [];
		const unsubscribe = useAvailableCatalogsStore.subscribe((state) => statuses.push(state.status));
		let release: (res: FetchResponse<unknown>) => void;
		jest.spyOn(FetchService, "fetch").mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
		const pending = load({ background: true, refreshPage: false });

		expect(useAvailableCatalogsStore.getState().status).toBe("ok");
		expect(useAvailableCatalogsStore.getState().isRequestPending).toBe(true);
		release(answer(true));
		await expect(pending).resolves.toBe(true);
		unsubscribe();
		expect(statuses).not.toContain("loading");
		expect(useAvailableCatalogsStore.getState().isRequestPending).toBe(false);
		expect(refreshPage).not.toHaveBeenCalled();
	});

	it("still shows the first load when it starts with a GES event", async () => {
		let release: (res: FetchResponse<unknown>) => void;
		jest.spyOn(FetchService, "fetch").mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
		const pending = load({ background: true, refreshPage: false });

		expect(useAvailableCatalogsStore.getState().status).toBe("loading");
		release(answer(false));
		await pending;
	});

	it("shows a failed background update and releases the request for a retry", async () => {
		useAvailableCatalogsStore.setState({ status: "ok" });
		jest.spyOn(FetchService, "fetch").mockResolvedValue({ ok: false } as FetchResponse);
		await load({ background: true });

		expect(useAvailableCatalogsStore.getState().status).toBe("error");
		expect(useAvailableCatalogsStore.getState().isRequestPending).toBe(false);
	});

	it("keeps an existing error visible until a background recovery succeeds", async () => {
		useAvailableCatalogsStore.setState({ status: "error" });
		let release: (res: FetchResponse<unknown>) => void;
		jest.spyOn(FetchService, "fetch").mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
		const pending = load({ background: true });

		expect(useAvailableCatalogsStore.getState().status).toBe("error");
		release(answer(false));
		await pending;
		expect(useAvailableCatalogsStore.getState().status).toBe("ok");
	});

	it("queues overlapping background events without showing loading", async () => {
		useAvailableCatalogsStore.setState({ status: "ok" });
		let release: (res: FetchResponse<unknown>) => void;
		const fetch = jest
			.spyOn(FetchService, "fetch")
			.mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
			.mockResolvedValue(answer(false));
		const first = load({ background: true });
		await expect(load({ background: true })).resolves.toBe(false);

		expect(fetch).toHaveBeenCalledTimes(1);
		expect(useAvailableCatalogsStore.getState().status).toBe("ok");
		release(answer(false));
		await first;
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(useAvailableCatalogsStore.getState().status).toBe("ok");
	});

	it("shows a manual retry queued behind a background recovery without a parallel request", async () => {
		useAvailableCatalogsStore.setState({ status: "error" });
		let release: (res: FetchResponse<unknown>) => void;
		const fetch = jest
			.spyOn(FetchService, "fetch")
			.mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
			.mockResolvedValue(answer(false));
		const first = load({ background: true, refreshPage: false });
		await load();

		expect(useAvailableCatalogsStore.getState().status).toBe("loading");
		expect(fetch).toHaveBeenCalledTimes(1);
		release(answer(false));
		await first;
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(useAvailableCatalogsStore.getState().status).toBe("ok");
	});

	it("coalesces context switches to the latest request and ignores the previous context result", async () => {
		let release: (res: FetchResponse<unknown>) => void;
		const fetch = jest
			.spyOn(FetchService, "fetch")
			.mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
			.mockResolvedValue(answer(false));
		const store = useAvailableCatalogsStore.getState();
		const first = store.load(new ApiUrlCreator("/first"), { contextKey: "first", background: true });
		await store.load(new ApiUrlCreator("/second"), { contextKey: "second", background: true });
		await store.load(new ApiUrlCreator("/latest"), { contextKey: "latest", background: true });
		expect(fetch).toHaveBeenCalledTimes(1);
		release(answer(true));
		await expect(first).resolves.toBe(true);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(fetch.mock.calls[1][0].toString()).toContain("/latest/api/");
		expect(useAvailableCatalogsStore.getState()).toMatchObject({
			status: "ok",
			contextKey: "latest",
			isRequestPending: false,
		});
		expect(refreshPage).toHaveBeenCalledTimes(1);
	});

	it("refreshes changed catalogs when GES queues an event behind the home page request", async () => {
		let release: (res: FetchResponse<unknown>) => void;
		jest.spyOn(FetchService, "fetch")
			.mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
			.mockResolvedValue(answer(true));
		const first = load({ background: true });
		await expect(load({ background: true, refreshPage: false })).resolves.toBe(false);
		release(answer(false));
		await expect(first).resolves.toBe(true);
		expect(refreshPage).toHaveBeenCalledTimes(1);
	});

	it("leaves a queued home page change to the GES caller waiting for the result", async () => {
		let release: (res: FetchResponse<unknown>) => void;
		jest.spyOn(FetchService, "fetch")
			.mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
			.mockResolvedValue(answer(true));
		const first = load({ background: true, refreshPage: false });
		await expect(load({ background: true })).resolves.toBe(false);
		release(answer(false));
		await expect(first).resolves.toBe(true);
		expect(refreshPage).not.toHaveBeenCalled();
	});

	it("refreshes the new workspace when the old request already updated their shared cache", async () => {
		const server = "https://queued-workspace-cache.example.test";
		const catalogs = [{ name: "guide", repo: "docs/guide", branch: "main" }];
		let release: (res: FetchResponse<unknown>) => void;
		const changes: boolean[] = [];
		const cachedAnswer = () => {
			const changed = writeAvailableCatalogs(server, "same-account", catalogs);
			changes.push(changed);
			return answer(changed);
		};
		jest.spyOn(FetchService, "fetch")
			.mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
			.mockImplementation(async () => cachedAnswer());
		const first = load({ background: true, contextKey: "workspace-a" });
		await load({ background: true, contextKey: "workspace-b" });
		release(cachedAnswer());
		await expect(first).resolves.toBe(true);
		expect(changes).toEqual([true, false]);
		expect(readAvailableCatalogs(server, "same-account")).toEqual(catalogs);
		expect(useAvailableCatalogsStore.getState()).toMatchObject({ status: "ok", contextKey: "workspace-b" });
		expect(refreshPage).toHaveBeenCalledTimes(1);
	});

	it("does not refresh twice when an unchanged request follows an applied change", async () => {
		let release: (res: FetchResponse<unknown>) => void;
		jest.spyOn(FetchService, "fetch")
			.mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
			.mockResolvedValue(answer(false));
		const first = load();
		await load({ background: true });
		release(answer(true));
		await expect(first).resolves.toBe(true);
		expect(refreshPage).toHaveBeenCalledTimes(1);
	});

	it("does not report an obsolete cache change to a GES caller after signing out", async () => {
		let release: (res: FetchResponse<unknown>) => void;
		jest.spyOn(FetchService, "fetch").mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
		const first = load({ background: true, refreshPage: false, contextKey: "signed-in" });
		useAvailableCatalogsStore.setState({ contextKey: undefined, status: "idle" });
		release(answer(true));
		await expect(first).resolves.toBe(false);
		expect(useAvailableCatalogsStore.getState().status).toBe("idle");
		expect(refreshPage).not.toHaveBeenCalled();
	});
});
