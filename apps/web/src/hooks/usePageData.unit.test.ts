import { snapshot } from "@core-ui/AppBusy";
import { rememberGesCloneReturn } from "@ext/enterprise/utils/gesCloneReturn";
import { act, renderHook } from "@testing-library/react";
import usePageData from "./usePageData";

// Via snapshot rather than window.appBusy: that bridge (AppBusyDebug) is an e2e contract and is
// not imported here.
const navigationHolds = () => snapshot().counts.navigation ?? 0;

type Deferred = { promise: Promise<unknown>; resolve: (value: unknown) => void };

const deferred = (): Deferred => {
	let resolve!: (value: unknown) => void;
	const promise = new Promise<unknown>((done) => {
		resolve = done;
	});
	return { promise, resolve };
};

const mockGetPageData = jest.fn();
const mockLocation = { path: "/", query: "" };
const mockSetLocation = jest.fn((to: string) => {
	const [pathname, search = ""] = to.split("#")[0].split("?");
	mockLocation.path = pathname;
	mockLocation.query = search;
});

jest.mock("@app/web/app", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag for a default export
	__esModule: true,
	default: async () => ({ contextFactory: { fromWeb: async () => ({}) } }),
}));
jest.mock("@app/web/commands", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag for a default export
	__esModule: true,
	default: () => ({ page: { getPageData: { path: "page/getPageData", do: mockGetPageData } } }),
}));
jest.mock("@plugins/index", () => ({ loadRouteWorkspacePlugins: async () => {} }));
jest.mock("@ui-kit/Toast", () => ({ toast: () => {} }));
jest.mock("@core-ui/hooks/useApi", () => ({ emitApiEvent: () => {} }));
jest.mock("@core-ui/getPageTitle", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag for a default export
	__esModule: true,
	default: (data: { data?: { articleProps?: { title?: string } } }) => data?.data?.articleProps?.title ?? "title",
}));
jest.mock("@core/RouterPath/RouterPathProvider", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag for a default export
	__esModule: true,
	default: { parsePath: () => ({ language: undefined }) },
}));
jest.mock("@ext/git/actions/Revisions/logic/utils/getQueryForDiffFromCatalogName", () => ({
	getQueryForDiffFromCatalogName: () => undefined,
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag for a default export
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/localization/core/Localizer", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag for a default export
	__esModule: true,
	default: { sanitize: (path: string) => path },
}));
jest.mock("@ext/loggers/opentelemetry", () => ({ logError: () => undefined, span: () => undefined }));
const mockResetModals = jest.fn();
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag for a default export
	__esModule: true,
	default: { resetValue: () => mockResetModals() },
}));
type RenameEvent = {
	from: { path: string };
	patch: { pathname: string; ref: { path: string }; title?: string };
	view: string | null;
	moved: boolean;
	mutable: { preventGoto?: boolean };
};
const mockRenameListeners: Array<(event: RenameEvent) => void> = [];
jest.mock("@ext/navigation/NavigationEvents", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag for a default export
	__esModule: true,
	default: {
		on: (name: string, listener: (event: RenameEvent) => void) => {
			if (name === "item-rename") mockRenameListeners.push(listener);
			return Symbol("token");
		},
		off: () => {},
	},
}));
jest.mock("../logic/Api/useLocation", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag for a default export
	__esModule: true,
	default: () => [mockLocation.path, mockSetLocation, mockLocation.query],
}));

const goTo = (path: string, query = "") => {
	mockLocation.path = path;
	mockLocation.query = query;
};

describe("usePageData owns loading a page, AppBusy included", () => {
	beforeEach(() => {
		goTo("/");
		mockGetPageData.mockReset();
		mockSetLocation.mockClear();
		// `off` above is a no-op, so listeners of the hooks earlier tests mounted are still here.
		mockRenameListeners.length = 0;
		window.resetIsFirstLoad = () => {};
		window.onNavigate = undefined;
	});

	test("the app is busy from the first render until the page data arrives", async () => {
		const page = deferred();
		mockGetPageData.mockReturnValueOnce(page.promise);

		const { result } = renderHook(() => usePageData());

		expect(navigationHolds()).toBe(1);
		expect(result.current.data).toBeUndefined();

		await act(async () => page.resolve({ data: {} }));

		expect(navigationHolds()).toBe(0);
		expect(result.current.data).toBeDefined();
	});

	test("forwards exact navigation for a missing notification article", async () => {
		goTo("/notes/gone", "exactArticle=true");
		mockGetPageData.mockResolvedValueOnce({ data: {} });
		await act(async () => {
			renderHook(() => usePageData());
		});
		expect(mockGetPageData).toHaveBeenCalledWith(
			expect.objectContaining({ path: "/notes/gone", exactArticle: true }),
		);
	});

	test("a failed load releases the hold and reports the error", async () => {
		mockGetPageData.mockRejectedValueOnce(new Error("boom"));

		const { result } = renderHook(() => usePageData());
		await act(async () => {});

		expect(navigationHolds()).toBe(0);
		expect(result.current.error).toBeDefined();
		expect(result.current.data).toBeUndefined();
	});

	test.each(["ready", "cloning", "clone-failed"])(
		"returns to the GES article only if its catalog is ready when home loads (%s)",
		async (status) => {
			const callback = deferred();
			const home = deferred();
			mockGetPageData.mockReturnValueOnce(callback.promise).mockReturnValueOnce(home.promise);
			const article = "/team/repo/main/-/article?mode=markdown#section";
			goTo("/team/repo/main/-/article", "oneTimeCode=code");
			const { rerender } = renderHook(() => usePageData());
			rememberGesCloneReturn("repo", article);
			await act(async () => callback.resolve({ page: "home", data: { catalogsLinks: [] } }));
			goTo("/");
			rerender();

			await act(async () => home.resolve({ page: "home", data: { catalogsLinks: [{ name: "repo", status }] } }));

			if (status === "ready") expect(mockSetLocation).toHaveBeenCalledWith(article, { replace: true });
			else expect(mockSetLocation).not.toHaveBeenCalled();
			expect(navigationHolds()).toBe(0);
		},
	);

	test("returns to the GES article when a home folder route loads with the catalog already ready", async () => {
		const callback = deferred();
		const folder = deferred();
		mockGetPageData.mockReturnValueOnce(callback.promise).mockReturnValueOnce(folder.promise);
		const article = "/team/repo/main/-/article?mode=markdown#section";
		goTo("/team/repo/main/-/article", "oneTimeCode=code");
		const { rerender } = renderHook(() => usePageData());
		rememberGesCloneReturn("repo", article);
		await act(async () => callback.resolve({ page: "home", data: { catalogsLinks: [] } }));
		goTo("/docs-folder");
		rerender();

		await act(async () =>
			folder.resolve({ page: "home", data: { catalogsLinks: [{ name: "repo", status: "ready" }] } }),
		);

		expect(mockSetLocation).toHaveBeenCalledWith(article, { replace: true });
		expect(navigationHolds()).toBe(0);
	});

	test("a request outrun by a newer one sets no data and does not release its successor's hold", async () => {
		const first = deferred();
		const second = deferred();
		mockGetPageData.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

		const { result, rerender } = renderHook(() => usePageData());
		goTo("/second");
		rerender();

		await act(async () => first.resolve({ data: {}, stale: true }));

		expect(navigationHolds()).toBe(1);
		expect(result.current.data).toBeUndefined();

		await act(async () => second.resolve({ data: {} }));

		expect(navigationHolds()).toBe(0);
		expect(result.current.data?.path).toBe("/second");
	});

	test("navigating to the same route with a different hash refreshes instead of staying busy forever", async () => {
		const first = deferred();
		const afterHash = deferred();
		mockGetPageData.mockReturnValueOnce(first.promise).mockReturnValueOnce(afterHash.promise);

		goTo("/page");
		renderHook(() => usePageData());
		await act(async () => first.resolve({ data: {} }));
		expect(navigationHolds()).toBe(0);

		await act(async () => {
			window.navigateTo("/page#anchor");
		});

		expect(mockSetLocation).not.toHaveBeenCalled();
		expect(mockGetPageData).toHaveBeenCalledTimes(2);
		expect(navigationHolds()).toBe(1);

		await act(async () => afterHash.resolve({ data: {} }));

		expect(navigationHolds()).toBe(0);
	});

	test("a refresh taken before a link was followed reads the page the link opened, not the one it left", async () => {
		const home = deferred();
		const catalog = deferred();
		const reread = deferred();
		mockGetPageData
			.mockReturnValueOnce(home.promise)
			.mockReturnValueOnce(catalog.promise)
			.mockReturnValueOnce(reread.promise);

		const { result, rerender } = renderHook(() => usePageData());
		await act(async () => home.resolve({ data: {} }));
		// The global `refreshPage` keeps this one until the page re-renders with the next page's data.
		const refreshOfHome = result.current.refresh;

		goTo("/catalog");
		rerender();
		await act(async () => {
			void refreshOfHome();
		});

		expect(mockGetPageData).toHaveBeenLastCalledWith(expect.objectContaining({ path: "/catalog" }));

		await act(async () => catalog.resolve({ data: {} }));
		await act(async () => reread.resolve({ data: {} }));

		expect(result.current.data?.path).toBe("/catalog");
		expect(navigationHolds()).toBe(0);
	});

	test("following a link closes the modal left open over the page", async () => {
		mockGetPageData.mockResolvedValue({ data: {} });
		mockResetModals.mockClear();

		renderHook(() => usePageData());
		await act(async () => {});

		await act(async () => {
			window.navigateTo("/catalog");
		});

		expect(mockResetModals).toHaveBeenCalledTimes(1);
		expect(mockSetLocation).toHaveBeenCalledWith("/catalog");
	});

	test("a link opened while the first page is still loading opens", async () => {
		// IsFirstLoadService.Provider sets it, and it mounts only with the first page.
		delete window.resetIsFirstLoad;
		const first = deferred();
		const next = deferred();
		mockGetPageData.mockReturnValueOnce(first.promise).mockReturnValueOnce(next.promise);
		goTo("/page");

		const { result, rerender } = renderHook(() => usePageData());

		await act(async () => {
			window.navigateTo("/catalog/article");
		});
		rerender();
		await act(async () => next.resolve({ data: {} }));
		await act(async () => first.resolve({ data: {} }));

		expect(result.current.data?.path).toBe("/catalog/article");
		expect(navigationHolds()).toBe(0);
	});

	test("navigating to another route hands the hold over to the load that follows it", async () => {
		const first = deferred();
		const next = deferred();
		mockGetPageData.mockReturnValueOnce(first.promise).mockReturnValueOnce(next.promise);

		goTo("/page");
		const { result, rerender } = renderHook(() => usePageData());
		await act(async () => first.resolve({ data: {} }));
		expect(result.current.data).toBeDefined();

		await act(async () => {
			window.navigateTo("/other");
		});

		// The hold is taken synchronously by navigateTo and stays taken while the next load runs:
		// the app never reports itself ready between the click and the page it opens.
		expect(navigationHolds()).toBe(1);
		expect(result.current.data).toBeUndefined();

		rerender();
		await act(async () => next.resolve({ data: {} }));

		expect(navigationHolds()).toBe(0);
		expect(result.current.data?.path).toBe("/other");
	});

	test("a rename answered in place retires the read in flight and releases its hold", async () => {
		const ref = { path: "cat/old.md" };
		const article = { page: "article", data: { articleProps: { ref } } };
		const first = deferred();
		const reread = deferred();
		mockGetPageData.mockReturnValueOnce(first.promise).mockReturnValueOnce(reread.promise);

		goTo("/cat/old");
		const { result } = renderHook(() => usePageData());
		await act(async () => first.resolve(article));
		expect(navigationHolds()).toBe(0);

		await act(async () => {
			void result.current.refresh();
		});
		expect(navigationHolds()).toBe(1);

		// The rename lands while that read is still out: the page is answered here, the read retired —
		// and the hold with it, since no read follows to release it.
		const mutable: { preventGoto?: boolean } = {};
		await act(async () => {
			for (const listener of mockRenameListeners)
				listener({
					from: ref,
					patch: { pathname: "/cat/new", ref: { path: "cat/new.md" } },
					view: null,
					moved: true,
					mutable,
				});
		});

		expect(mutable.preventGoto).toBeUndefined();
		expect(result.current.data?.path).toBe("/cat/new");
		expect(navigationHolds()).toBe(0);

		await act(async () => reread.resolve(article));

		expect(result.current.data?.path).toBe("/cat/new");
		expect(navigationHolds()).toBe(0);
	});

	const retitle = (ref: { path: string }, title: string) => {
		const mutable: { preventGoto?: boolean } = {};
		for (const listener of mockRenameListeners)
			listener({
				from: ref,
				patch: { pathname: "/cat/canonical", ref, title },
				view: null,
				moved: false,
				mutable,
			});
		return mutable;
	};

	test("a title-only change keeps the address the page was opened by, edit after edit", async () => {
		const ref = { path: "cat/article.md" };
		mockGetPageData.mockResolvedValueOnce({ page: "article", data: { articleProps: { ref, title: "Old" } } });

		goTo("/cat/old-alias");
		const { result } = renderHook(() => usePageData());
		await act(async () => {});
		const loaded = result.current.data;

		let first: { preventGoto?: boolean };
		await act(async () => {
			first = retitle(ref, "First");
		});
		let second: { preventGoto?: boolean };
		await act(async () => {
			second = retitle(ref, "Second");
		});

		expect(first.preventGoto).toBeUndefined();
		expect(second.preventGoto).toBeUndefined();
		// The page data stays the object that was loaded: a new one would reset the article props store
		// to it and drop what reached the store since. The store takes the title from the editor.
		expect(result.current.data).toBe(loaded);
		expect(result.current.data?.path).toBe("/cat/old-alias");
		expect(document.title).toBe("Second");
		expect(mockGetPageData).toHaveBeenCalledTimes(1);
	});

	test("a title-only change lets a read of the same page in flight land", async () => {
		const ref = { path: "cat/article.md" };
		const reread = deferred();
		mockGetPageData
			.mockResolvedValueOnce({ page: "article", data: { articleProps: { ref, title: "Old" } } })
			.mockReturnValueOnce(reread.promise);

		goTo("/cat/article");
		const { result } = renderHook(() => usePageData());
		await act(async () => {});
		await act(async () => {
			void result.current.refresh();
		});
		expect(navigationHolds()).toBe(1);

		await act(async () => {
			retitle(ref, "Edited");
		});
		expect(navigationHolds()).toBe(1);

		await act(async () =>
			reread.resolve({ page: "article", data: { articleProps: { ref, title: "Edited" }, fresh: true } }),
		);

		expect(navigationHolds()).toBe(0);
		expect(result.current.data?.data).toMatchObject({ fresh: true });
	});
});
