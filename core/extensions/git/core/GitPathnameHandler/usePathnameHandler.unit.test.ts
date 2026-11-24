/** biome-ignore-all lint/style/useNamingConvention: expected */
import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import usePathnameHandler from "@ext/git/core/GitPathnameHandler/usePathnameHandler";
import { renderHook, waitFor } from "@testing-library/react";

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
jest.mock("@core-ui/ContextServices/ApiUrlCreator", () => ({
	__esModule: true,
	default: {
		value: {
			getCurrentBranch: () => "/current-branch",
			getMergeData: () => "/merge-data",
			getStorageCanPull: () => "/can-pull",
			getStorageHaveToPull: () => "/have-to-pull",
		},
	},
}));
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
