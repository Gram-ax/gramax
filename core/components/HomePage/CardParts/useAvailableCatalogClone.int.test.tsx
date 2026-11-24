import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CommandTree, createCommands, findCommand } from "@app/commands";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type PageDataContext from "@core/Context/PageDataContext";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type Url from "@core-ui/ApiServices/Types/Url";
import trimRoutePrefix from "@core-ui/ApiServices/trimRoutePrefix";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import User from "@ext/security/logic/User/User";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import useAvailableCatalogClone from "./useAvailableCatalogClone";

type StartCloneRequest = { url: (api: ApiUrlCreator) => Url; opts: { body: unknown } };

const mockSendRequest = jest.fn<void, [StartCloneRequest]>();

jest.mock("@core-ui/hooks/useApi", () => ({
	...jest.requireActual("@core-ui/hooks/useApi"),
	useDeferApi: () => ({ call: (request: StartCloneRequest) => mockSendRequest(request) }),
}));
jest.mock("@core/Api/useRouter", () => ({
	...jest.requireActual("@core/Api/useRouter"),
	useRouter: () => ({ pushPath: jest.fn() }),
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isWeb: false, isTauri: false, isDocportal: true }),
}));

const sourceData = {
	sourceType: SourceType.gitHub,
	domain: "localhost:8174",
	protocol: "http",
	token: "",
	userEmail: "test@test.test",
	userName: "test",
};
const link = { name: "remoteRep", repo: "remoteRep", branch: "master", status: "not-loaded" } as CatalogLink;

let root: string;
let app: Application;
let commands: CommandTree;
let ctx: Context;
let homeContext: PageDataContext;

const Providers = ({ children }: { children: ReactElement }) => (
	<PageDataContextService.Provider value={homeContext}>
		<SourceDataService.Provider value={[sourceData]}>{children}</SourceDataService.Provider>
	</PageDataContextService.Provider>
);

const loading = () => app.wm.current().getAllCatalogs().get(link.name);

// What the portal's API route makes of the request: the query from the URL, the body from JSON.
const sendToServer = async ({ url, opts }: StartCloneRequest) => {
	const request = url(new ApiUrlCreator(""));
	const command = findCommand(commands, trimRoutePrefix(request));
	const query = Object.fromEntries(new URL(request.toString(), "http://portal").searchParams);
	await command.do(command.params(ctx, query, JSON.parse(JSON.stringify(opts.body))));
};

const homeCard = async () =>
	(await commands.page.getHomePageData.do({ ctx, path: "/" })).data.catalogsLinks.find(
		({ name }) => name === link.name,
	);

const openPage = async (path: string) => (await commands.page.getPageData.do({ ctx, path })).data as ArticlePageData;

// Jest runs as "docportal": catalogs are read-only and linked by name, as on docportal.
describe("Loading an available catalog on the portal", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-available-clone-"));
		process.env.ROOT_PATH = root;
		app = await getApp();
		commands = createCommands(app);
		// A base user reads everything: CI sets GES_URL, whose anonymous user would read nothing.
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
		jest.spyOn(app.rp, "getSourceData").mockReturnValue(sourceData as never);
		homeContext = (await commands.page.getHomePageData.do({ ctx, path: "/" })).context;
		jest.spyOn(WorkspaceService, "current").mockReturnValue({
			enterprise: { gesUrl: "http://localhost:8174" },
		} as ClientWorkspaceConfig);
	});

	afterAll(async () => {
		await RepositoryProvider.resetRepo();
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("loads the catalog in place and its home page card links to it", async () => {
		const { result } = renderHook(() => useAvailableCatalogClone(link), { wrapper: Providers });
		act(() => result.current.start());
		await sendToServer(mockSendRequest.mock.lastCall[0]);
		expect(loading().props.redirectOnClone).toBeUndefined();

		await waitFor(() => expect(loading().props.isCloning).toBeFalsy(), { timeout: 20_000 });

		const { pathname } = await homeCard();
		expect(pathname).toBe("/remoteRep");
		const page = await openPage(pathname);
		expect(page.pageError).toBeUndefined();
		expect(page.catalogProps).toMatchObject({ notFound: false, name: link.name });
	}, 30_000);
});
