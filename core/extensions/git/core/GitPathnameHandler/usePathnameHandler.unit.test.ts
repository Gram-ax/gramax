/** biome-ignore-all lint/style/useNamingConvention: expected */
import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import { pullForPage, usePathnamePullStatus } from "@ext/git/core/GitPathnameHandler/pull/logic/pathnamePull";
import usePathnameHandler from "@ext/git/core/GitPathnameHandler/usePathnameHandler";
import { act, renderHook, waitFor } from "@testing-library/react";

const mockRouter = { hash: "", path: "", pushPath: jest.fn() };
const mockCatalogProps: { currentBranch?: string } = {};

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => mockRouter,
}));
jest.mock("@core/RouterPath/RouterPathProvider", () => {
	const actual = jest.requireActual("@core/RouterPath/RouterPathProvider").default;
	return {
		__esModule: true,
		default: {
			isEditorPathname: () => true,
			parsePath: (path: string) => actual.parsePath(path),
			updatePathnameData: (base: unknown, data: unknown) => actual.updatePathnameData(base, data),
		},
	};
});
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		getCurrentBranch: () => "/current-branch",
		getMergeData: () => "/merge-data",
		getStorageCanPull: () => "/can-pull",
		getStorageHaveToPull: () => "/have-to-pull",
	};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	__esModule: true,
	default: { resetValue: jest.fn(), setValue: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: { value: { isArticle: true } },
}));
jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setDefaultView: jest.fn(), setLoadingView: jest.fn() },
}));
jest.mock("@core-ui/hooks/useWatch", () => ({
	__esModule: true,
	default: (callback: () => void) => callback(),
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (store: { data: unknown }) => unknown) => selector({ data: mockCatalogProps }),
}));
jest.mock("@ext/git/actions/Sync/logic/SyncService", () => {
	const { createEventEmitter } = jest.requireActual("@core/Event/EventEmitter");
	return { __esModule: true, default: { events: createEventEmitter(), sync: jest.fn() } };
});
jest.mock("@ext/git/actions/Revisions/logic/hooks/useIsRevision", () => ({ useIsRevision: () => false }));
jest.mock("@ext/git/core/GitPathnameHandler/checkout/logic/useOnPathnameUpdateBranch", () => ({
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@ext/storage/components/useIsSourceDataValid", () => ({
	__esModule: true,
	default: () => true,
}));
jest.mock("@ext/storage/logic/utils/useStorage", () => ({ useIsRepoOk: () => true }));

/** An article address on `branch`, the way the router hands it out: without the leading slash. */
const articleAddress = (branch: string) => `gitlab.example.com/group/catalog/${branch}/-/article`;

const answer = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

/**
 * The repository behind the page: what the app would answer about it right now. `mergeData` is the first
 * thing the handler reads; holding it open is the window in which the user can act.
 */
const repository = (branch: string) => {
	const state = { branch, releaseMergeData: () => {} };
	const mergeData = new Promise((resolve) => {
		state.releaseMergeData = () => resolve(undefined);
	});

	jest.mocked(FetchService.fetch).mockImplementation(((url: string) => {
		if (url === "/merge-data") return mergeData.then(() => answer({ ok: true }));
		if (url === "/current-branch") return answer({ name: state.branch });
		if (url === "/have-to-pull") return answer(false);
		return answer(null);
	}) as unknown as typeof FetchService.fetch);

	return state;
};

const handlerFinished = () => waitFor(() => expect(ArticleViewService.setDefaultView).toHaveBeenCalled());

describe("usePathnameHandler", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it("keeps the rendered article visible while git state is being fetched", async () => {
		jest.mocked(FetchService.fetch).mockReturnValue(new Promise(() => undefined));
		mockRouter.path = `/${articleAddress("master")}`;
		mockCatalogProps.currentBranch = "master";

		renderHook(() => usePathnameHandler(true));

		await waitFor(() => expect(FetchService.fetch).toHaveBeenCalledWith("/merge-data"));
		expect(ArticleViewService.setLoadingView).not.toHaveBeenCalled();
	});

	describe("a catalog whose conflict waits in the manifest", () => {
		const deferredConflict = () => {
			jest.mocked(FetchService.fetch).mockImplementation(((url: string) => {
				if (url === "/merge-data") return answer({ deferred: true, mergeFiles: [], ok: false });
				if (url === "/current-branch") return answer({ name: "master" });
				if (url === "/have-to-pull") return answer(false);
				return answer(null);
			}) as unknown as typeof FetchService.fetch);
		};

		it("leaves the article to show it instead of covering it with the merge editor", async () => {
			deferredConflict();
			mockRouter.path = `/${articleAddress("master")}`;
			mockCatalogProps.currentBranch = "master";

			renderHook(() => usePathnameHandler(true));
			await handlerFinished();

			expect(ModalToOpenService.setValue).not.toHaveBeenCalledWith(ModalToOpen.MergeConfirm, expect.anything());
		});

		it("still refuses to pull over it", async () => {
			deferredConflict();
			mockRouter.path = `/${articleAddress("master")}`;
			mockCatalogProps.currentBranch = "master";

			renderHook(() => usePathnameHandler(true));
			await handlerFinished();

			expect(FetchService.fetch).not.toHaveBeenCalledWith("/have-to-pull");
		});
	});

	describe("opening an address that names a branch", () => {
		it("offers to switch when the address names another branch than the page was opened on", async () => {
			const repo = repository("master");
			mockRouter.path = `/${articleAddress("feature")}`;
			mockCatalogProps.currentBranch = "master";

			renderHook(() => usePathnameHandler(true));
			repo.releaseMergeData();
			await handlerFinished();

			expect(ModalToOpenService.setValue).toHaveBeenCalledWith(ModalToOpen.CheckoutHandler, {
				branchToCheckout: "feature",
				currentBranchName: "master",
			});
			expect(mockRouter.pushPath).toHaveBeenCalledWith(articleAddress("master"));
		});

		it("does not offer to switch back from a branch the user moved to while the handler was reading", async () => {
			const repo = repository("master");
			mockRouter.path = `/${articleAddress("master")}`;
			mockCatalogProps.currentBranch = "master";

			renderHook(() => usePathnameHandler(true));
			await waitFor(() => expect(FetchService.fetch).toHaveBeenCalledWith("/merge-data"));

			// The user creates a branch in the app: the repository is on it before the address catches up.
			repo.branch = "temp-branch";
			repo.releaseMergeData();
			await handlerFinished();

			expect(ModalToOpenService.setValue).not.toHaveBeenCalledWith(
				ModalToOpen.CheckoutHandler,
				expect.anything(),
			);
			expect(mockRouter.pushPath).not.toHaveBeenCalled();
		});
	});
});

describe("what the page is told about the pull on opening it", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	type Reply = { ok: boolean; body?: unknown };

	/** A repository on `master` that answers the pull questions as given; `merge-data` is always clean. */
	const remote = ({ haveToPull, canPull }: { haveToPull: Reply; canPull?: Reply }) => {
		jest.mocked(FetchService.fetch).mockImplementation(((url: string) => {
			if (url === "/merge-data") return answer({ ok: true });
			if (url === "/current-branch") return answer({ name: "master" });
			const reply = url === "/have-to-pull" ? haveToPull : canPull;
			return Promise.resolve({ ok: reply.ok, json: () => Promise.resolve(reply.body) });
		}) as unknown as typeof FetchService.fetch);
	};

	const finish = (ok: boolean) => SyncService.events.emit("finish", { syncData: { mergeData: { ok } } as never });

	/** A sync the way SyncService runs one: "start", then whatever `end` reports. */
	const syncEndingWith = (end: () => Promise<unknown>) =>
		jest.mocked(SyncService.sync).mockImplementation(async () => {
			await SyncService.events.emit("start", {});
			await end();
		});

	const openArticle = () => {
		mockRouter.path = `/${articleAddress("master")}`;
		mockCatalogProps.currentBranch = "master";
		renderHook(() => usePathnameHandler(true));
		return renderHook(() => usePathnamePullStatus());
	};

	it("is pulling from the first render, before the repository has answered anything", () => {
		jest.mocked(FetchService.fetch).mockReturnValue(new Promise(() => undefined));

		const status = openArticle();

		expect(status.result.current).toBe("pulling");
	});

	it("is synced when the repository has nothing new", async () => {
		remote({ haveToPull: { ok: true, body: false } });

		const status = openArticle();
		await handlerFinished();

		expect(status.result.current).toBe("synced");
	});

	it("is failed when the repository cannot be asked", async () => {
		remote({ haveToPull: { ok: false } });

		const status = openArticle();
		await handlerFinished();

		expect(status.result.current).toBe("failed");
	});

	it("is failed, not left pulling, when asking the repository throws", async () => {
		jest.mocked(FetchService.fetch).mockImplementation(((url: string) => {
			if (url === "/merge-data") return answer({ ok: true });
			if (url === "/current-branch") return answer({ name: "master" });
			return Promise.resolve({ ok: true, json: () => Promise.reject(new Error("not json")) });
		}) as unknown as typeof FetchService.fetch);

		mockRouter.path = `/${articleAddress("master")}`;
		const status = renderHook(() => usePathnamePullStatus());

		await act(() => expect(pullForPage(useApiUrlCreator(), mockRouter.path)).rejects.toThrow("not json"));

		expect(status.result.current).toBe("failed");
	});

	it("stays pulling until the sync has brought the changes in, then is synced", async () => {
		remote({ haveToPull: { ok: true, body: true }, canPull: { ok: true, body: true } });
		let bringChanges: () => void;
		const changes = new Promise<void>((resolve) => {
			bringChanges = resolve;
		});
		syncEndingWith(() => changes.then(() => finish(true)));

		const status = openArticle();
		await waitFor(() => expect(SyncService.sync).toHaveBeenCalled());
		expect(status.result.current).toBe("pulling");

		bringChanges();
		await handlerFinished();
		expect(status.result.current).toBe("synced");
	});

	it("is failed when the sync does not go through", async () => {
		remote({ haveToPull: { ok: true, body: true }, canPull: { ok: true, body: true } });
		syncEndingWith(() => SyncService.events.emit("error", { error: null, apiUrlCreator: null }));

		const status = openArticle();
		await handlerFinished();

		expect(status.result.current).toBe("failed");
	});

	it("follows a sync started elsewhere, such as the Sync button of the catalog", async () => {
		remote({ haveToPull: { ok: true, body: true }, canPull: { ok: true, body: false } });
		const status = openArticle();
		await handlerFinished();

		await act(() => SyncService.events.emit("start", {}));
		expect(status.result.current).toBe("pulling");

		await act(() => finish(true));
		expect(status.result.current).toBe("synced");
	});

	it("needs a sync from the user when their own changes stand in the way", async () => {
		remote({ haveToPull: { ok: true, body: true }, canPull: { ok: true, body: false } });

		const status = openArticle();
		await handlerFinished();

		expect(status.result.current).toBe("needs-sync");
		expect(SyncService.sync).not.toHaveBeenCalled();
		expect(ModalToOpenService.setValue).toHaveBeenCalledWith(ModalToOpen.PullHandler);
	});

	it("says nothing when the address names another branch: the checkout offer takes over", async () => {
		const repo = repository("master");
		mockRouter.path = `/${articleAddress("feature")}`;
		mockCatalogProps.currentBranch = "master";

		renderHook(() => usePathnameHandler(true));
		const status = renderHook(() => usePathnamePullStatus());
		repo.releaseMergeData();
		await handlerFinished();

		expect(status.result.current).toBe("idle");
	});
});
