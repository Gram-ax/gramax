import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCommands } from "@app/commands";
import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import * as environment from "@app/resolveModule/env";
import { PortalContext } from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import ScopedCatalogsResolver from "@ext/git/core/ScopedCatalogs/events/ScopedCatalogsResolver";

const AUTHOR = {
	GIT_AUTHOR_NAME: "test",
	GIT_AUTHOR_EMAIL: "test@test.com",
	GIT_COMMITTER_NAME: "test",
	GIT_COMMITTER_EMAIL: "test@test.com",
};

const md = (body: string) => `---\ntitle: A\n---\n\n${body}\n`;

const root = mkdtempSync(join(tmpdir(), "gx-diff-item-content-"));
const docs = join(root, "docs");
const providerPaths = [".gramax/fragments/example.md", ".gramax/templates/example.md"];
const git = (args: string) => execSync(`git ${args}`, { cwd: docs, stdio: "pipe", env: { ...process.env, ...AUTHOR } });

const ctx = new PortalContext();
let app: Application;
let executingEnvironment: jest.SpyInstance;

const catalog = async () => (await app.wm.current().getContextlessCatalog("docs")) as Catalog;

const shownInChangesPanel = async () => {
	const { tree } = await createCommands(app).versionControl.diff.getDiffItemContent.do({
		ctx,
		catalogName: "docs",
		scope: "workdir",
		filePath: new Path("a.md"),
		isResource: false,
	});
	return JSON.stringify(tree);
};

describe("The changes panel shows an article as it is in the working tree", () => {
	beforeAll(async () => {
		mkdirSync(docs, { recursive: true });
		writeFileSync(join(docs, ".doc-root.yaml"), "title: Docs\n");
		writeFileSync(join(docs, "a.md"), md("Committed text"));
		mkdirSync(join(docs, "files"), { recursive: true });
		writeFileSync(join(docs, "files/scheme.drawio.svg"), "<svg>old-diagram</svg>");
		for (const path of providerPaths) {
			mkdirSync(join(docs, path, ".."), { recursive: true });
			writeFileSync(
				join(docs, path),
				md('Published provider text\n\n<drawio path="./../../files/scheme.drawio.svg" />'),
			);
		}
		git("init -q -b master");
		git("add -A");
		git('commit -q -m "init"');

		delete global.app;
		delete global.commands;
		delete global.config;
		process.env.ROOT_PATH = root;
		app = await getApp({ ...getConfig(), isReadOnly: false });
		executingEnvironment = jest.spyOn(environment, "getExecutingEnvironment").mockReturnValue("tauri");
		new ScopedCatalogsResolver(app.wm.current(), app.rp).mount();
	});

	afterAll(async () => {
		executingEnvironment?.mockRestore();
		await RepositoryProvider.resetRepo();
		delete global.app;
		delete global.commands;
		delete global.config;
		rmSync(root, { recursive: true, force: true });
	});

	test("after the workspace has replaced the catalog object more than once", async () => {
		expect(await shownInChangesPanel()).toContain("Committed text");

		// Each `files-changed` from git ends in `Catalog.update()`, which puts a new catalog object into the workspace.
		await (await catalog()).update();
		expect(await shownInChangesPanel()).toContain("Committed text");
		await (await catalog()).update();

		writeFileSync(join(docs, "a.md"), md("Local edit"));
		await (await catalog()).update();

		const shown = await shownInChangesPanel();
		expect(shown).toContain("Local edit");
		expect(shown).not.toContain("Committed text");
	});

	test.each(providerPaths)("loads the published visual comparison and context for %s", async (filePath) => {
		const commands = createCommands(app);
		const scope = { commit: git("rev-parse HEAD").toString().trim() };
		writeFileSync(join(docs, filePath), md("Unpublished provider text"));

		const diff = await commands.versionControl.diff.getDiffItemContent.do({
			catalogName: "docs",
			ctx,
			filePath: new Path(filePath),
			isResource: false,
			scope,
		});
		expect(diff.content).toContain("Published provider text");
		expect(JSON.stringify(diff.tree)).toContain("Published provider text");
		expect(JSON.stringify(diff.tree)).not.toContain("Unpublished provider text");

		const page = await commands.page.getScopedPageDataByArticleData.do({
			articlePath: `docs/${filePath}`,
			catalogName: "docs",
			ctx,
			scope,
		});
		expect(page.articleProps.title).toBe("A");

		rmSync(join(docs, "files/scheme.drawio.svg"), { force: true });
		const scopedCreator = new ApiUrlCreator("", page.catalogProps.name, page.articleProps.ref.path);
		const query = scopedCreator.getArticleResource("./../../files/scheme.drawio.svg").query;
		const resource = await commands.article.resource.get.do(commands.article.resource.get.params(ctx, query, null));
		expect(resource).toBeDefined();
		expect((await resource.hashItem.getContent()).toString()).toBe("<svg>old-diagram</svg>");
	});
});
