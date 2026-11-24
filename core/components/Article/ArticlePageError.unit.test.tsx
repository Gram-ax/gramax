/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import ArticlePageError from "@components/Article/ArticlePageError";
import ArticleErrorHandler from "@ext/errorHandlers/client/components/ArticleErrorHandler";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import { setPathnamePullStatus, useFollowSyncs } from "@ext/git/core/GitPathnameHandler/pull/logic/pathnamePull";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";

const PATH = "/gitlab.example.com/group/catalog/master/-/new-article";

const mockPushQuery = jest.fn();
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ path: PATH, query: {}, pushQuery: mockPushQuery }) }));
jest.mock("@ext/bugsnag/logic/sendBug", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
// A hook, as the real service is: reading it outside a function component throws.
jest.mock("@core-ui/ContextServices/PageDataContext", () => {
	const { createContext, useContext } = jest.requireActual("react");
	const context = createContext({ conf: { isReadOnly: false }, isLogged: true });
	return {
		__esModule: true,
		default: {
			get value() {
				return useContext(context);
			},
		},
	};
});
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isWeb: false }) }));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (store: { data: unknown }) => unknown) => selector({ data: {} }),
}));
jest.mock("@ext/git/actions/Sync/logic/SyncService", () => {
	const { createEventEmitter } = jest.requireActual("@core/Event/EventEmitter");
	return { __esModule: true, default: { events: createEventEmitter(), sync: jest.fn() } };
});

test("a reader whose sync stops at a merge conflict is still asked to sync, not told to check the network", async () => {
	jest.mocked(SyncService.sync).mockImplementation(async () => {
		await SyncService.events.emit("start", {});
		await SyncService.events.emit("finish", { syncData: { mergeData: { ok: false } } as never });
	});
	renderHook(() => useFollowSyncs());
	setPathnamePullStatus(PATH, "needs-sync");
	render(<ArticlePageError error={{ kind: "article-not-found", path: "new-article" } as never} />);

	await act(async () => fireEvent.click(screen.getByText(t("sync"))));

	expect(screen.getByText(t("article.page-error.article-not-found.needs-sync.title"))).toBeTruthy();
	expect(screen.queryByText(t("article.page-error.article-not-found.remedy-failed"))).toBeNull();
});

describe("Every failure to show an article leads to its markup", () => {
	beforeEach(() => mockPushQuery.mockClear());

	test("a crash while drawing the article opens the markup from the error page", () => {
		const Crash = () => {
			throw new RangeError("Not a table node: tableRow");
		};
		jest.spyOn(console, "error").mockImplementation(() => {});

		render(
			<ArticleErrorHandler>
				<Crash />
			</ArticleErrorHandler>,
		);
		fireEvent.click(screen.getByText(t("article.unreadable.open-markup")));

		expect(screen.getByText(t("article.page-error.unknown.title"))).toBeTruthy();
		expect(mockPushQuery).toHaveBeenCalledWith({ mode: "markdown" });
	});

	test("markup the parser placed opens on its line", () => {
		render(<ArticlePageError error={{ kind: "markup", line: 7 }} />);
		fireEvent.click(screen.getByText(t("article.unreadable.open-markup")));

		expect(mockPushQuery).toHaveBeenCalledWith({ mode: "markdown", line: "7" });
	});

	test("markup the parser could not place still opens", () => {
		render(<ArticlePageError error={{ kind: "markup" }} />);
		fireEvent.click(screen.getByText(t("article.unreadable.open-markup")));

		expect(mockPushQuery).toHaveBeenCalledWith({ mode: "markdown" });
	});
});
