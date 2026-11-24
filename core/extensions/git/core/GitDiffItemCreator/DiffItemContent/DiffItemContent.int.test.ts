import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCommands } from "@app/commands";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";

const AUTHOR = {
	GIT_AUTHOR_NAME: "test",
	GIT_AUTHOR_EMAIL: "test@test.com",
	GIT_COMMITTER_NAME: "test",
	GIT_COMMITTER_EMAIL: "test@test.com",
};

const md = (body: string) => `---\ntitle: A\n---\n\n${body}\n`;

const root = mkdtempSync(join(tmpdir(), "gx-diff-item-content-"));
const docs = join(root, "docs");
const git = (args: string) => execSync(`git ${args}`, { cwd: docs, stdio: "pipe", env: { ...process.env, ...AUTHOR } });

const ctx = new TestContext();
let app: Application;

const catalog = async () => (await app.wm.current().getContextlessCatalog("docs")) as Catalog;

const shownInChangesPanel = async () => {
	const { editTree } = await createCommands(app).versionControl.diff.getDiffItemContent.do({
		ctx,
		catalogName: "docs",
		scope: "workdir",
		filePath: new Path("a.md"),
		isResource: false,
	});
	return JSON.stringify(editTree);
};

describe("The changes panel shows an article as it is in the working tree", () => {
	beforeAll(async () => {
		mkdirSync(docs, { recursive: true });
		writeFileSync(join(docs, ".doc-root.yaml"), "title: Docs\n");
		writeFileSync(join(docs, "a.md"), md("Committed text"));
		git("init -q -b master");
		git("add -A");
		git('commit -q -m "init"');

		delete global.app;
		delete global.commands;
		delete global.config;
		process.env.ROOT_PATH = root;
		app = await getApp();
	});

	afterAll(async () => {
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
});
