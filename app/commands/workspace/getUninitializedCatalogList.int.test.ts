import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getNameAfterMove from "@app/commands/article/getNameAfterMove";
import moveArticle from "@app/commands/article/move";
import listCatalogs from "@app/commands/workspace/getUninitializedCatalogList";
import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import User from "@ext/security/logic/User/User";
import cloneSubject from "@ext/storage/logic/cloneSubject";

let root: string;
let app: Application;
let ctx: Context;

const write = (path: string, content: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};

const list = async (onlyReady = true) => {
	const args = listCatalogs.params(
		ctx,
		{ workspacePath: app.wm.current().path(), onlyReady: String(onlyReady) },
		undefined,
	);
	return (await listCatalogs.do(args)).catalogSummary.map(({ name }) => name).sort();
};

const addLocalFolder = async (name: string) => {
	const workspace = app.wm.current();
	const path = new Path(name);
	const entry = await workspace.getFileStructure().getCatalogEntryByPath(path);
	entry.setRepository(await app.rp.getRepositoryByPath(path, workspace.getFileProvider()));
	workspace.addCatalogEntry(entry);
	return entry;
};

beforeEach(async () => {
	delete global.app;
	delete global.commands;
	delete global.config;
	root = mkdtempSync(join(tmpdir(), "gx-move-targets-"));
	process.env.ROOT_PATH = root;
	for (const name of ["source", "local", "cloning", "failed", "gone", "broken"])
		write(`${name}/.doc-root.yaml`, `title: ${name}\n`);
	write("source/article.md", "---\ntitle: Article\n---\n\nKeep this article.\n");
	write("orphan/partial.pack", "unfinished clone");
	write("broken/.git/HEAD", "invalid git metadata");
	for (const name of ["unborn", "git-without-docroot"]) execFileSync("git", ["init", "-q", join(root, name)]);
	execFileSync(
		"git",
		[
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@example.com",
			"commit",
			"-qm",
			"Initial catalog",
			"--allow-empty",
		],
		{
			cwd: join(root, "git-without-docroot"),
		},
	);
	app = await getApp({ ...getConfig(), isReadOnly: false });
	ctx = { ...(await app.contextFactory.fromWeb({ language: "en" })), user: new User() };
	for (const command of [listCatalogs, getNameAfterMove, moveArticle]) Reflect.set(command, "_app", app);
	app.wm.current().getAllCatalogs().get("cloning").props.isCloning = true;
	rmSync(join(root, "gone"), { recursive: true });
	const subject = cloneSubject(app.wm.current().path(), "failed");
	app.operations.start({ kind: "clone", subject, keepOutcome: true }, async () => {
		throw new DefaultError("Clone failed; the partial folder could not be removed");
	});
	await new Promise<void>((resolve) => app.operations.onSettled("clone", subject, () => resolve()));
});

afterEach(async () => {
	await RepositoryProvider.resetRepo();
	rmSync(root, { recursive: true, force: true });
	delete global.app;
	delete global.commands;
	delete global.config;
});

test("offers only usable local catalogs for an article move", async () => {
	expect(await list()).toEqual(["git-without-docroot", "local", "source"]);
});

test("keeps the existing directory list for the link chooser", async () => {
	expect(await list(false)).toEqual([
		"broken",
		"cloning",
		"failed",
		"git-without-docroot",
		"local",
		"orphan",
		"source",
		"unborn",
	]);
});

test("a failed clone does not become a move target just because its partial folder survived", async () => {
	const failed = app.wm.current().getAllCatalogs().get("failed");
	expect(failed.props.isCloning).not.toBe(true);
	expect(existsSync(join(root, "failed"))).toBe(true);
	expect(await list()).not.toContain("failed");
});

test("keeps an unopened local Markdown folder available without doc-root or Git", async () => {
	write("plain-folder/nested/article.md", "# A local article\n");
	const entry = await addLocalFolder("plain-folder");
	expect(entry.upgrade("catalog")).toBeNull();

	expect(await list()).toContain("plain-folder");
});

test("rejects remote-backed clone residue with a doc-root but no readable HEAD", async () => {
	write("remote-partial/.doc-root.yaml", "title: Partial clone\n");
	execFileSync("git", ["init", "-q", join(root, "remote-partial")]);
	execFileSync("git", ["remote", "add", "origin", "https://git.example.test/group/catalog.git"], {
		cwd: join(root, "remote-partial"),
	});
	await addLocalFolder("remote-partial");

	expect(await list()).not.toContain("remote-partial");
});

test("keeps an unpublished local Git catalog without a remote or commits available", async () => {
	write("local-git/.doc-root.yaml", "title: Local Git\n");
	execFileSync("git", ["init", "-q", join(root, "local-git")]);
	await addLocalFolder("local-git");

	expect(await list()).toContain("local-git");
});

test.each(["preflight", "move"])(
	"refuses a target that starts cloning after the menu was loaded (%s)",
	async (command) => {
		expect(await list()).toContain("local");
		app.wm.current().getAllCatalogs().get("local").props.isCloning = true;
		const args = {
			ctx,
			articlePath: new Path("source/article.md"),
			sourceCatalogName: "source",
			targetWorkspacePath: app.wm.current().path(),
			targetCatalogName: "local",
		};
		const run =
			command === "preflight"
				? getNameAfterMove.do({ ...args, createNewCatalog: false })
				: moveArticle.do({ ...args, setName: "article", setTitle: "Article" });
		await expect(run).rejects.toBeInstanceOf(DefaultError);
		expect(existsSync(join(root, "source/article.md"))).toBe(true);
		expect(existsSync(join(root, "local/article"))).toBe(false);
	},
);
