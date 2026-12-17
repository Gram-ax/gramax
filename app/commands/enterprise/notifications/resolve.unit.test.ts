import Path from "@core/FileProvider/Path/Path";
import { AliasIndex } from "@core/FileStructue/Alias/AliasIndex";
import { catalogResourceId } from "@ext/enterprise/notifications/logic/catalogResourceId";
import SecurityRules from "@ext/security/logic/SecurityRules";
import resolve from "./resolve";

jest.mock("@core/Api/middleware/CatalogReadMiddleware", () => ({
	CatalogReadMiddleware: jest.fn(() => ({ forCommand: jest.fn() })),
}));
jest.mock("@core/Api/middleware/MainMiddleware", () => ({
	MainMiddleware: jest.fn(() => ({ forCommand: jest.fn() })),
}));
jest.mock("@ext/security/logic/SecurityRules", () => ({ canReadCatalog: jest.fn() }));
jest.mock("@ext/enterprise/notifications/logic/catalogResourceId", () => ({ catalogResourceId: jest.fn() }));

const mockCanView = jest.fn(() => true);
jest.mock("@ext/rules/RuleProvider", () => jest.fn(() => ({ getItemFilters: () => [mockCanView] })));

const resourceId = "bank/cards";
let mockPortal = false;
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	isServerMode: () => mockPortal,
}));

const setup = () => {
	mockPortal = false;
	mockCanView.mockReturnValue(true);
	const catalog = {
		name: "cards",
		props: { resolvedVersions: [] as { name: string }[] },
		repo: { gvc: { getCurrentBranchName: jest.fn().mockResolvedValue("feature") } },
		getItemRefPath: (path: Path) => new Path("checkout").join(path),
		findItemByItemPath: jest.fn(),
		getRootCategory: () => ({ logicPath: "cards", folderPath: new Path("checkout/docs") }),
		findArticle: jest.fn(),
		aliases: { findArticle: jest.fn() },
		getPathname: jest.fn((article) => (article.logicPath ? `/${article.logicPath}` : `/cards/${article.id}`)),
	};
	Reflect.set(resolve, "_app", { wm: { current: () => ({ getCatalog: async () => catalog }) } });
	jest.mocked(catalogResourceId).mockResolvedValue(resourceId);
	jest.mocked(SecurityRules.canReadCatalog).mockReturnValue(true);
	return catalog;
};

const open = (path = "docs/A.md") => resolve.do({ ctx: { user: {} } as never, resourceId, path });

const openPublished = () =>
	resolve.do({ ctx: { user: {} } as never, resourceId, path: "docs/A.md", branch: "release/docs" });

test("an editor checks out the publication branch before searching for the article in the target catalog", async () => {
	const catalog = setup();
	await expect(openPublished()).resolves.toEqual({
		kind: "checkout",
		catalogName: "cards",
		currentBranch: "feature",
		branch: "release/docs",
		articlePath: "checkout/docs/A.md",
	});
	expect(catalog.findItemByItemPath).not.toHaveBeenCalled();
	catalog.repo.gvc.getCurrentBranchName.mockResolvedValue("release/docs");
	catalog.findItemByItemPath.mockReturnValue({ id: "published" });
	await expect(openPublished()).resolves.toEqual({ kind: "article", pathname: "/cards/published" });
});

test("the portal opens only the requested published version, without switching the shared catalog", async () => {
	const catalog = setup();
	mockPortal = true;
	await expect(openPublished()).resolves.toEqual({ kind: "noAccess" });
	catalog.props.resolvedVersions = [{ name: "release/docs" }];
	const published = {
		...catalog,
		props: { resolvedVersion: { name: "release/docs" } },
		findItemByItemPath: () => ({ id: "published" }),
	};
	const getCatalog = jest.fn().mockResolvedValueOnce(catalog).mockResolvedValueOnce(published);
	Reflect.set(resolve, "_app", { wm: { current: () => ({ getCatalog }) } });
	await expect(openPublished()).resolves.toEqual({ kind: "article", pathname: "/cards/published" });
	expect(getCatalog.mock.calls[1][0]).toBe("cards:release%2Fdocs");
});

test("opens the article at the current alias target of an old notification", async () => {
	const catalog = setup();
	catalog.aliases.findArticle.mockReturnValue({ id: "C" });
	await expect(open()).resolves.toEqual({ kind: "article", pathname: "/cards/C" });
	expect(catalog.aliases.findArticle).toHaveBeenCalledWith("cards/A", [], undefined);
});

test("a live article at the old address takes precedence over an alias", async () => {
	const catalog = setup();
	catalog.findItemByItemPath.mockReturnValue({ id: "A" });
	await expect(open()).resolves.toEqual({ kind: "article", pathname: "/cards/A" });
	expect(catalog.aliases.findArticle).not.toHaveBeenCalled();
});

test("returns not found if the article and its alias are gone", async () => {
	setup();
	await expect(open()).resolves.toEqual({ kind: "notFound", pathname: "/cards/A?exactArticle=true" });
});

test("checks catalog access before resolving a path or its alias", async () => {
	const catalog = setup();
	jest.mocked(SecurityRules.canReadCatalog).mockReturnValue(false);
	await expect(open()).resolves.toEqual({ kind: "noAccess" });
	expect(catalog.findItemByItemPath).not.toHaveBeenCalled();
	expect(catalog.aliases.findArticle).not.toHaveBeenCalled();
});

test.each([
	["docs/start.md", "cards", "start"],
	["docs/ack.md", "cards/new-ack", "ack"],
])("opens a saved path %s through the catalog alias index", async (path, destination, oldName) => {
	const catalog = setup();
	const index = AliasIndex.build([
		{
			logicPath: destination,
			aliases: [`cards/${oldName}`],
			isCategory: destination === "cards",
		},
	]);
	catalog.aliases.findArticle.mockImplementation((logicPath) => {
		const target = index.resolve(logicPath);
		return target === null ? undefined : { id: target };
	});
	await expect(open(path)).resolves.toEqual({ kind: "article", pathname: `/cards/${destination}` });
});

test.each([true, false])("an unavailable commit opens the branch article (portal=%s)", async (portal) => {
	const catalog = setup();
	mockPortal = portal;
	catalog.findItemByItemPath.mockReturnValue({ id: "A" });
	const params = {
		ctx: { user: {} } as never,
		resourceId,
		path: "docs/A.md",
		branch: "feature",
		published: "a".repeat(40),
	};
	await expect(resolve.do(params)).resolves.toEqual({ kind: "article", pathname: "/cards/A" });
	if (portal) {
		mockCanView.mockReturnValue(false);
		await expect(resolve.do(params)).resolves.toEqual({ kind: "noAccess" });
	}
});
