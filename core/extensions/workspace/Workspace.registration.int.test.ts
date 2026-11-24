import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ApplicationCache from "@app/cache/ApplicationCache";
import create from "@app/commands/catalog/create";
import getBrotherFileNames from "@app/commands/catalog/getBrotherFileNames";
import startClone from "@app/commands/storage/startClone";
import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { articleErrorCode } from "@core/FileStructue/Article/ArticleError";
import { createFormSchema } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import type CatalogEditProps from "@ext/catalog/actions/propsEditor/model/CatalogEditProps";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import t from "@ext/localization/locale/translate";
import User from "@ext/security/logic/User/User";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type { Workspace } from "@ext/workspace/Workspace";

jest.spyOn(GitStorage.prototype, "push").mockImplementation(() => Promise.resolve());

const FOLDER = new Path(".workspace/kit");
const NAME = "shared-kit";
const RESERVED_ERROR = "This name belongs to the shared kit";

const userData: SourceData = { sourceType: SourceType.gitHub, userEmail: "test@test.test", userName: "test" };

let registrations = 0;

/** What a registrant looks like: it registers its catalog, and reserves the name, at every workspace init. */
class KitRegistrant implements EventHandlerCollection {
	constructor(private _workspace: Workspace) {}

	mount() {
		this._workspace.events.on("on-entries-read", async ({ mutableEntries }) => {
			registrations++;
			await this._workspace.registerCatalog(mutableEntries, {
				path: FOLDER,
				name: NAME,
				props: { description: "From the registrant" },
				behavior: { unlisted: true },
			});
			await this._workspace.registerCatalog(mutableEntries, {
				path: new Path("kb"),
				name: "knowledge",
				behavior: { unlisted: true },
			});
			this._workspace.reserveCatalogName(NAME, () => RESERVED_ERROR);
		});
	}
}

let root: string;
let app: Application;
let ctx: Context;

const write = (path: string, content: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};

const workspace = () => app.wm.current();
const kit = () => workspace().getAllCatalogs().get(NAME);

// The app wires no registrant of its own; a test one is handed to the workspace manager the way the app hands its own.
const reinit = async (registrant = true) => {
	Reflect.set(app.wm, "_onInit", (ws: Workspace) => (registrant ? [new KitRegistrant(ws)] : []));
	await app.wm.setWorkspace(workspace().path());
};

const commitKit = async () => {
	const fp = MountFileProvider.fromDefault(new Path(root));
	await GitVersionControl.init(fp.default(), FOLDER, userData);
	const repo = new WorkdirRepository(
		FOLDER,
		fp,
		new GitVersionControl(FOLDER, fp),
		new GitStorage(FOLDER, fp),
		new ApplicationCache(),
	);
	repo.subscribeFpEvents();
	await repo.flushGitStaging();
	await repo.publish({
		commitMessage: "init",
		data: userData,
		filesToPublish: [new Path(".doc-root.yaml"), new Path("fragments/_index.md"), new Path("fragments/f1.md")],
	});
	repo.unsubscribeEvents();
};

describe("A catalog registered at a known folder", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-registration-"));
		process.env.ROOT_PATH = root;

		write("docs/.doc-root.yaml", "title: Docs\n");
		write("docs/a.md", "# A\n");
		write(`${NAME}/.doc-root.yaml`, "title: Users kit\n");
		write(`${NAME}/mine.md`, "# Mine\n");
		write(".workspace/kit/.doc-root.yaml", "title: Kit\ndescription: From the repository\n");
		write("closed/.doc-root.yaml", "title: Closed\nhidden: true\n");
		write("kb/.doc-root.yaml", "title: Knowledge\n");
		write("closed/a.md", "# A\n");
		write(".workspace/kit/fragments/_index.md", "---\ntitle: Fragments\n---\n");
		write(".workspace/kit/fragments/f1.md", "---\ntitle: First\n---\n\nfirst fragment\n");
		await commitKit();

		app = await getApp({ ...getConfig(), isReadOnly: false });
		// A base user reads everything: CI sets GES_URL, whose anonymous user would read nothing.
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
	});

	beforeEach(async () => {
		await reinit();
	});

	afterAll(async () => {
		await RepositoryProvider.resetRepo();
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("is registered under its explicit name at every init, and only while registered", async () => {
		const before = registrations;
		await reinit();

		expect(registrations).toBe(before + 1);
		expect(kit().basePath.value).toBe(".workspace/kit");
		expect(workspace().getAllCatalogs().has("kit")).toBe(false);

		await reinit(false);
		const folders = Array.from(workspace().getAllCatalogs().values()).map((c) => c.basePath.value);
		expect(folders).not.toContain(".workspace/kit");
		expect(workspace().getAllCatalogs().get(NAME).basePath.value).toBe(NAME);
	});

	test("wins over a user catalog of the same name, whose files stay", async () => {
		const sameName = Array.from(workspace().getAllCatalogs().values()).filter((c) => c.name === NAME);

		expect(sameName.map((c) => c.basePath.value)).toEqual([".workspace/kit"]);
		expect(existsSync(join(root, NAME, "mine.md"))).toBe(true);
	});

	test("is unlisted on the home page, yet has a link and opens by it", async () => {
		const sitePresenter = app.sitePresenterFactory.fromContext(ctx);
		const home = await sitePresenter.getHomePageData(await workspace().config());
		expect(home.catalogsLinks.map((link) => link.name)).toEqual(["docs"]);

		const catalog = await workspace().getCatalog(NAME, ctx);
		const props = await sitePresenter.serializeCatalogProps(catalog);
		expect(props.link?.name).toBe(NAME);

		const { article } = await sitePresenter.getArticleByPathOfCatalog([NAME, "fragments", "f1"]);
		expect(article?.ref.path.value).toBe(".workspace/kit/fragments/f1.md");
		expect(article.error).toBeUndefined();

		const nav = await sitePresenter.getCatalogNav(catalog, article.ref.path.value);
		expect(nav.map((link) => link.title)).toEqual(["Fragments"]);
	});

	test("differs from a catalog hidden in its doc-root, which has no link and no page by a direct link", async () => {
		const sitePresenter = app.sitePresenterFactory.fromContext(ctx);
		const closed = await workspace().getCatalog("closed", ctx);

		expect((await sitePresenter.serializeCatalogProps(closed)).link).toBeNull();
		const { article } = await sitePresenter.getArticleByPathOfCatalog(["closed", "a"]);
		expect(articleErrorCode(article.error)).toBe(404);
	});

	test("keeps its name through a reload and a read by reference", async () => {
		await workspace().refreshCatalog(NAME);
		const catalog = await workspace().getContextlessCatalog(NAME);
		expect(catalog.name).toBe(NAME);
		expect(catalog.props.description).toBe("From the registrant");
		expect(catalog.behavior.unlisted).toBe(true);

		const scoped = await catalog.repo.scopedCatalogs.getScopedCatalog(
			catalog.basePath,
			workspace().getFileStructure(),
			{ reference: "master" },
		);
		expect(scoped.name).toBe(`${NAME}:master`);
		catalog.repo.scopedCatalogs.invalidateCache();
	});

	test("does not write its registered props into the doc-root", async () => {
		const catalog = await workspace().getCatalog(NAME, ctx);
		await catalog.updateProps({ title: "Kit renamed", url: NAME } as CatalogEditProps, app.resourceUpdaterFactory);

		const docroot = readFileSync(join(root, ".workspace/kit/.doc-root.yaml"), "utf8");
		expect(docroot).toContain("Kit renamed");
		expect(docroot).toContain("From the repository");
		expect(docroot).not.toContain("From the registrant");
		expect(catalog.props.description).toBe("From the registrant");
	});

	describe("reserves its name", () => {
		test("with the reserver's text, whatever the case", () => {
			const at = (folder: string) => new Path(folder);
			expect(workspace().catalogNameError(NAME, at(NAME))).toBe(RESERVED_ERROR);
			expect(workspace().catalogNameError("Shared-KIT", at("Shared-KIT"))).toBe(RESERVED_ERROR);
			expect(workspace().catalogNameError(NAME, FOLDER, FOLDER)).toBeNull();
			expect(workspace().catalogNameError("fresh", at("fresh"))).toBeNull();
		});

		test("against creating a catalog", async () => {
			Reflect.set(create, "_app", app);

			await expect(create.do({ ctx, props: { url: "Shared-Kit", title: "x" } })).rejects.toThrow(RESERVED_ERROR);
			expect(readFileSync(join(root, NAME, ".doc-root.yaml"), "utf8")).toBe("title: Users kit\n");
			expect(kit().basePath.value).toBe(".workspace/kit");
		});

		test("against renaming a catalog", async () => {
			const docs = await workspace().getCatalog("docs", ctx);

			await expect(
				docs.updateProps({ title: "Docs", url: NAME } as CatalogEditProps, app.resourceUpdaterFactory),
			).rejects.toThrow(RESERVED_ERROR);
			expect(existsSync(join(root, "docs", "a.md"))).toBe(true);
			expect(workspace().getAllCatalogs().get("docs").basePath.value).toBe("docs");
		});

		test("against cloning a catalog into a folder of that name", async () => {
			Reflect.set(startClone, "_app", app);
			const data = { name: NAME, group: "g", source: { ...userData, domain: "localhost" } };

			await expect(startClone.do({ ctx, path: new Path(NAME), data })).rejects.toThrow(RESERVED_ERROR);
			expect(kit().basePath.value).toBe(".workspace/kit");
			expect(existsSync(join(root, NAME, "mine.md"))).toBe(true);
		});

		test("and every folder that holds a registered catalog or lies inside one", () => {
			const alreadyExists = t("catalog.error.already-exist");

			expect(workspace().catalogNameError("tools", new Path(".workspace"))).toBe(alreadyExists);
			expect(workspace().catalogNameError("inner", new Path(".workspace/kit/inner"))).toBe(alreadyExists);
		});

		test("and a name the workspace scan would skip", async () => {
			Reflect.set(create, "_app", app);
			const docs = await workspace().getCatalog("docs", ctx);
			const unreadable = t("catalog.error.unreadable-name");

			await expect(create.do({ ctx, props: { url: ".hidden", title: "x" } })).rejects.toThrow(unreadable);
			await expect(
				docs.updateProps({ title: "Docs", url: ".workspace" } as CatalogEditProps, app.resourceUpdaterFactory),
			).rejects.toThrow(unreadable);
			expect(existsSync(join(root, ".hidden"))).toBe(false);
			expect(existsSync(join(root, "docs", "a.md"))).toBe(true);
		});

		test("until it is freed", () => {
			workspace().unreserveCatalogName("SHARED-KIT");

			expect(workspace().reservedCatalogNameError(NAME, new Path(NAME))).toBeNull();
		});

		test("and the folder of a catalog registered under another name", async () => {
			Reflect.set(create, "_app", app);
			const docs = await workspace().getCatalog("docs", ctx);

			await expect(create.do({ ctx, props: { url: "KB", title: "x" } })).rejects.toThrow(
				t("catalog.error.already-exist"),
			);
			await expect(
				docs.updateProps({ title: "Docs", url: "kb" } as CatalogEditProps, app.resourceUpdaterFactory),
			).rejects.toThrow(t("catalog.error.already-exist"));
			expect(readFileSync(join(root, "kb", ".doc-root.yaml"), "utf8")).toBe("title: Knowledge\n");
			expect(existsSync(join(root, "docs", "a.md"))).toBe(true);
		});

		test("in the form that names a catalog", async () => {
			Reflect.set(getBrotherFileNames, "_app", app);
			const inUse = await getBrotherFileNames.do({ catalogName: "docs" });
			expect(inUse.reserved).toEqual([{ name: NAME, error: RESERVED_ERROR }]);
			expect(inUse.names).toContain(NAME);

			const schema = createFormSchema({
				allCatalogNames: inUse.names,
				reservedCatalogNames: inUse.reserved,
				validateEncodingSymbolsUrl: () => true,
			});
			const result = schema.shape.url.safeParse("shared-kit");
			expect(result.success).toBe(false);
			expect(result.error?.issues[0].message).toBe(RESERVED_ERROR);
		});

		test("and keeps it for the registered catalog, which cannot be renamed", async () => {
			const catalog = await workspace().getCatalog(NAME, ctx);
			await expect(
				catalog.updateProps({ title: "Other", url: "other" } as CatalogEditProps, app.resourceUpdaterFactory),
			).rejects.toThrow(t("catalog.error.registered-name"));
			expect(readFileSync(join(root, ".workspace/kit/.doc-root.yaml"), "utf8")).not.toContain("Other");
			expect(existsSync(join(root, ".workspace/other"))).toBe(false);
		});
	});

	test("registered while the workspace runs, displaces a catalog named alike, and leaves when unregistered", async () => {
		await workspace().registerCatalog({ entries: [] }, { path: new Path(".workspace/late"), name: "DOCS" });

		expect(workspace().getAllCatalogs().get("DOCS").basePath.value).toBe(".workspace/late");
		expect(workspace().getAllCatalogs().has("docs")).toBe(false);
		expect(existsSync(join(root, "docs", "a.md"))).toBe(true);

		await workspace().unregisterCatalog(new Path(".workspace/late"));

		expect(workspace().getAllCatalogs().has("DOCS")).toBe(false);
		expect(await workspace().reconcileCatalogFromDisk("docs")).toBe("added");
		expect(workspace().getAllCatalogs().get("docs").basePath.value).toBe("docs");
	});

	test("keeps a folder that holds a registered catalog, whatever its case", async () => {
		for (const folder of [".workspace", ".WORKSPACE"])
			await expect(workspace().removeCatalogByPath(new Path(folder))).rejects.toThrow(
				"holds another catalog and is not deleted",
			);
		expect(existsSync(join(root, ".workspace/kit/.doc-root.yaml"))).toBe(true);
		expect(kit().basePath.value).toBe(".workspace/kit");
	});

	test("is deleted by its folder", async () => {
		const removed: string[] = [];
		workspace().events.on("remove-catalog", ({ name }) => {
			removed.push(name);
		});

		await workspace().removeCatalogByPath(FOLDER);

		expect(removed).toEqual([NAME]);
		expect(workspace().getAllCatalogs().has(NAME)).toBe(false);
		expect(existsSync(join(root, ".workspace/kit"))).toBe(false);
		expect(existsSync(join(root, NAME, "mine.md"))).toBe(true);
		expect(existsSync(join(root, "docs", "a.md"))).toBe(true);
	});

	test("stays registered while missing on disk, and a peer refresh re-reads it from its folder", async () => {
		expect(kit().basePath.value).toBe(".workspace/kit");
		expect(await workspace().reconcileCatalogFromDisk(NAME)).toBe("removed");

		write(".workspace/kit/.doc-root.yaml", "title: Kit\n");
		expect(await workspace().reconcileCatalogFromDisk(NAME)).toBe("added");
		expect(kit().basePath.value).toBe(".workspace/kit");
	});
});
