import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getNameAfterMove from "@app/commands/article/getNameAfterMove";
import moveArticle from "@app/commands/article/move";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import t from "@ext/localization/locale/translate";
import User from "@ext/security/logic/User/User";

let root: string;
let app: Application;
let ctx: Context;
let unregisterKit: () => void;

const write = (path: string, content: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};

const onDisk = (path: string) => existsSync(join(root, path));

const move = (path: string, name: string, targetCatalogName = "dst") =>
	moveArticle.do({
		ctx,
		setName: name,
		setTitle: name,
		articlePath: new Path(path),
		sourceCatalogName: "src",
		targetWorkspacePath: app.wm.current().path(),
		targetCatalogName,
		resolution: null,
	});

describe("Moving an article made from a template", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-move-templates-"));
		process.env.ROOT_PATH = root;

		write("src/.doc-root.yaml", "title: Source\n");
		write("src/.gramax/templates/local.md", "---\ntitle: Local\n---\n\nlocal template\n");
		write("src/by-local.md", "---\ntitle: By local\ntemplate: local\n---\n\n");
		write("src/by-missing.md", "---\ntitle: By missing\ntemplate: missing\n---\n\n");
		write("src/plain.md", "---\ntitle: Plain\ndescription: Kept on move\n---\n\nplain\n");

		write("dst/.doc-root.yaml", "title: Target\n");
		write("dst/a.md", "# A\n");
		write("dst/.gramax/templates/missing.md", "---\ntitle: Missing here\n---\n\ntarget template\n");

		write("kit/.doc-root.yaml", "title: Kit\n");
		write("kit/shared.md", "---\ntitle: Shared\n---\n\nshared template\n");

		app = await getApp();
		ctx = { ...(await app.contextFactory.fromWeb({ language: "en" })), user: new User() };
		for (const command of [moveArticle, getNameAfterMove]) Reflect.set(command, "_app", app);
	});

	beforeEach(async () => {
		await app.wm.setWorkspace(app.wm.current().path());
		const workspace = app.wm.current();
		const kit = await workspace.getContextlessCatalog("kit");
		unregisterKit = workspace.getFileStructure().articleScopes.register("kit", {
			title: { en: "the shared materials" },
			resolve: async (type, id) => {
				const article = kit.findItemByItemPath<Article>(new Path(`kit/${id}.md`));
				return type === "template" && article ? { article, owner: kit } : null;
			},
		});
	});

	afterEach(() => unregisterKit());

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("refuses a missing template the target catalog has a template for, without naming the shared materials", async () => {
		const taken = t("article.move.template-taken-unresolved")
			.replace("{{catalog}}", "Target")
			.replace("{{template}}", "Missing here");

		await expect(move("src/by-missing.md", "by-missing")).rejects.toThrow(taken);

		expect(onDisk("src/by-missing.md")).toBe(true);
	});

	test("creates no new catalog for an article it refuses", async () => {
		const before = Array.from(app.wm.current().getAllCatalogs().keys());

		await expect(
			getNameAfterMove.do({
				ctx,
				articlePath: new Path("src/by-local.md"),
				sourceCatalogName: "src",
				targetWorkspacePath: app.wm.current().path(),
				targetCatalogName: null,
				createNewCatalog: true,
			}),
		).rejects.toThrow(t("article.move.cannot-move-template"));

		expect(Array.from(app.wm.current().getAllCatalogs().keys())).toEqual(before);
	});

	test("moves an article without a template with its props", async () => {
		await move("src/plain.md", "plain");

		expect(readFileSync(join(root, "dst/plain/_index.md"), "utf8")).toContain("description: Kept on move");
	});
});
