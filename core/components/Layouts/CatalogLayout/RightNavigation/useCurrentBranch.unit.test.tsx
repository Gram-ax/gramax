import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import {
	CatalogStoreProvider,
	useCatalogPropsStore,
} from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import BranchUpdaterService, {
	type OnBranchUpdateErrorListener,
	type OnBranchUpdateListener,
} from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import type GitBranchData from "@ext/git/core/GitBranch/model/GitBranchData";
import { act, render, renderHook } from "@testing-library/react";
import { type ReactNode, useMemo } from "react";
import { useCurrentBranch } from "./useCurrentBranch";

const branch = (name: string): GitBranchData => ({
	name,
	lastCommitModify: "",
	lastCommitAuthor: "",
	lastCommitAuthorMail: "",
	lastCommitOid: "",
});

const catalogProps = (name: string, sourceName: string | null) => ({ name, sourceName }) as ClientCatalogProps;

const inCatalog =
	(name: string) =>
	({ children }: { children: ReactNode }) => (
		<CatalogStoreProvider data={catalogProps(name, "github.com")}>{children}</CatalogStoreProvider>
	);

// Loads the branch only for a catalog with a storage, as BranchButton does.
const StorageBranch = ({ apiUrlCreator }: { apiUrlCreator: ApiUrlCreator }) => {
	const hasStorage = useCatalogPropsStore((state) => Boolean(state.data?.sourceName));
	useCurrentBranch(hasStorage, apiUrlCreator);
	return null;
};

// Pairs the api and the catalog props of one page the way ContextProviders does.
const CatalogPage = ({ catalog, sourceName }: { catalog: string; sourceName: string | null }) => {
	const apiUrlCreator = useMemo(() => new ApiUrlCreator("", catalog, "article.md"), [catalog]);
	return (
		<CatalogStoreProvider data={catalogProps(catalog, sourceName)}>
			<StorageBranch apiUrlCreator={apiUrlCreator} />
		</CatalogStoreProvider>
	);
};

describe("useCurrentBranch", () => {
	afterEach(() => {
		jest.restoreAllMocks();
		BranchUpdaterService.reset();
	});

	it("returns the cached branch and follows branch updates", () => {
		let listener: OnBranchUpdateListener;
		let errorListener: OnBranchUpdateErrorListener;
		Reflect.set(BranchUpdaterService, "_branch", branch("main"));
		jest.spyOn(BranchUpdaterService, "addListener").mockImplementation((next) => {
			listener = next;
		});
		jest.spyOn(BranchUpdaterService, "addOnErrorListener").mockImplementation((next) => {
			errorListener = next;
		});
		const removeListener = jest.spyOn(BranchUpdaterService, "removeListener").mockImplementation();
		const removeErrorListener = jest.spyOn(BranchUpdaterService, "removeOnErrorListener").mockImplementation();

		const updateBranch = jest.spyOn(BranchUpdaterService, "updateBranch").mockResolvedValue();
		const apiUrlCreator = new ApiUrlCreator("", "catalog", "article.md");
		const { result, unmount } = renderHook(() => useCurrentBranch(true, apiUrlCreator), {
			wrapper: inCatalog("catalog"),
		});
		expect(result.current.branch?.name).toBe("main");
		expect(updateBranch).toHaveBeenCalledWith(apiUrlCreator, OnBranchUpdateCaller.Init);

		act(() => {
			void listener(branch("feature"), OnBranchUpdateCaller.Checkout);
		});
		expect(result.current.branch?.name).toBe("feature");

		act(() => {
			void errorListener(new Error("broken repository"));
		});
		expect(result.current.hasError).toBe(true);

		unmount();
		expect(removeListener).toHaveBeenCalledWith(listener);
		expect(removeErrorListener).toHaveBeenCalledWith(errorListener);
	});

	it("does not initialize the branch again when only the article changes", () => {
		jest.spyOn(BranchUpdaterService, "addListener").mockImplementation();
		jest.spyOn(BranchUpdaterService, "addOnErrorListener").mockImplementation();
		const updateBranch = jest.spyOn(BranchUpdaterService, "updateBranch").mockResolvedValue();
		const firstArticleApi = new ApiUrlCreator("", "catalog", "first.md");
		const secondArticleApi = new ApiUrlCreator("", "catalog", "second.md");
		const { rerender } = renderHook(({ apiUrlCreator }) => useCurrentBranch(true, apiUrlCreator), {
			initialProps: { apiUrlCreator: firstArticleApi },
			wrapper: inCatalog("catalog"),
		});

		rerender({ apiUrlCreator: secondArticleApi });

		expect(updateBranch).toHaveBeenCalledTimes(1);
	});

	it("does not load the branch of a catalog without a storage opened from a catalog with one", () => {
		jest.spyOn(BranchUpdaterService, "addListener").mockImplementation();
		jest.spyOn(BranchUpdaterService, "addOnErrorListener").mockImplementation();
		const updateBranch = jest.spyOn(BranchUpdaterService, "updateBranch").mockResolvedValue();
		const { rerender } = render(<CatalogPage catalog="linked" sourceName="github.com" />);

		rerender(<CatalogPage catalog="local" sourceName={null} />);

		const loadedCatalogs = updateBranch.mock.calls.map(([apiUrlCreator]) => apiUrlCreator.catalogName);
		expect(loadedCatalogs).toEqual(["linked"]);
	});

	it("loads the branch of a catalog with a storage once the page switches to it", () => {
		jest.spyOn(BranchUpdaterService, "addListener").mockImplementation();
		jest.spyOn(BranchUpdaterService, "addOnErrorListener").mockImplementation();
		const updateBranch = jest.spyOn(BranchUpdaterService, "updateBranch").mockResolvedValue();
		const { rerender } = render(<CatalogPage catalog="local" sourceName={null} />);

		rerender(<CatalogPage catalog="linked" sourceName="github.com" />);

		const loadedCatalogs = updateBranch.mock.calls.map(([apiUrlCreator]) => apiUrlCreator.catalogName);
		expect(loadedCatalogs).toEqual(["linked"]);
	});

	it("loads the branch once per catalog when moving between catalogs with a storage", () => {
		jest.spyOn(BranchUpdaterService, "addListener").mockImplementation();
		jest.spyOn(BranchUpdaterService, "addOnErrorListener").mockImplementation();
		jest.spyOn(BranchUpdaterService, "removeListener").mockImplementation();
		jest.spyOn(BranchUpdaterService, "removeOnErrorListener").mockImplementation();
		const updateBranch = jest.spyOn(BranchUpdaterService, "updateBranch").mockResolvedValue();
		const { rerender } = render(<CatalogPage catalog="first" sourceName="github.com" />);

		rerender(<CatalogPage catalog="second" sourceName="github.com" />);

		const loadedCatalogs = updateBranch.mock.calls.map(([apiUrlCreator]) => apiUrlCreator.catalogName);
		expect(loadedCatalogs).toEqual(["first", "second"]);
	});
});
