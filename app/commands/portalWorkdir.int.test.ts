/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import {
	articleMd,
	createSandbox,
	docRoot,
	PortalContext,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import LibGit2Commands from "@ext/git/core/GitCommands/LibGit2Commands";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { execFileSync } from "child_process";
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "fs";
import { join } from "path";

describe("DocPortal opens existing workdir catalogs from Git", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	let first: string;
	let second: string;
	let beforeOpen: ReturnType<typeof snapshot>;

	const git = (...args: string[]) =>
		execFileSync("git", args, { cwd: join(sandbox.root, "A") })
			.toString()
			.trim();
	const commit = (message: string) => {
		git("add", "-A");
		git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", message);
		return git("rev-parse", "HEAD");
	};
	const catalog = () => app.wm.current().getContextlessCatalog("A");
	const read = (file: string) =>
		app.wm
			.current()
			.getFileProvider()
			.read(new Path(`A/${file}`));
	const snapshot = () => ({
		files: readdirSync(join(sandbox.root, "A"))
			.filter((name) => name !== ".git")
			.sort()
			.map((name) => [name, readFileSync(join(sandbox.root, "A", name)).toString("base64")]),
		index: readFileSync(join(sandbox.root, "A/.git/index")).toString("base64"),
		config: readFileSync(join(sandbox.root, "A/.git/config"), "utf8"),
		stash: git("rev-parse", "--verify", "--quiet", "refs/stash"),
	});

	beforeEach(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("Published"),
			"A/article.md": articleMd("Published", "first published body"),
			"A/deleted.md": articleMd("Published deleted"),
		});
		git("init", "-q", "-b", "main");
		first = commit("first");
		git("checkout", "-qb", "other");
		writeFileSync(join(sandbox.root, "A/article.md"), articleMd("Other", "other published body"));
		second = commit("second");
		git("checkout", "-q", "main");
		git("remote", "add", "origin", "https://example.com/team/catalog");
		// Keep a pre-existing stash as well as staged and unstaged changes.
		writeFileSync(join(sandbox.root, "A/article.md"), articleMd("Stashed"));
		git("stash", "push", "-qm", "existing stash");
		writeFileSync(join(sandbox.root, "A/.gitattributes"), "*.md -diff\n");
		git("add", ".gitattributes");
		writeFileSync(join(sandbox.root, "A/article.md"), articleMd("Local", "unpublished body"));
		writeFileSync(join(sandbox.root, "A/local.md"), articleMd("Local only"));
		writeFileSync(join(sandbox.root, "A/.doc-root.yaml"), docRoot("Unpublished"));
		unlinkSync(join(sandbox.root, "A/deleted.md"));
		beforeOpen = snapshot();
		({ app, commands } = await startServerApp(sandbox.root));
	});

	afterEach(async () => {
		resetServerApp();
		await RepositoryProvider.resetRepo();
		sandbox.dispose();
	});

	test("loads published metadata and articles, including files missing from the working tree", async () => {
		const entries = await app.wm.current().getAllCatalogs();
		expect(entries.get("A").props.title).toBe("Published");
		const loaded = await catalog();
		expect(loaded.repo.isBare).toBe(true);
		expect(await read("article.md")).toContain("first published body");
		expect(await read("deleted.md")).toContain("Published deleted");
		expect(await app.wm.current().getFileProvider().exists(new Path("A/local.md"))).toBe(false);
		expect(loaded.findItemByItemPath(new Path("A/deleted.md"))).toBeDefined();
		expect(loaded.findItemByItemPath(new Path("A/local.md"))).toBeNull();
		expect(snapshot()).toEqual(beforeOpen);
	});

	test("switches Git trees without changing worktree files, index, config or existing stashes", async () => {
		await catalog();
		const before = snapshot();
		await expect(commands.versionControl.statuses.do({ ctx: undefined, catalogName: "A" })).resolves.toEqual([]);
		const loaded = await catalog();
		await commands.versionControl.branch.checkout.do({
			ctx: new PortalContext(),
			catalogName: "A",
			branch: "other",
			articlePath: new Path("A/article.md"),
			transferChanges: true,
		});
		expect(await read("article.md")).toContain("other published body");
		expect(git("branch", "--show-current")).toBe("other");
		expect(snapshot()).toEqual(before);
		await RepositoryProvider.resetRepo();
		await loaded.repo.checkout({ data: undefined, branch: "main" });
		expect(await read("article.md")).toContain("first published body");
		expect(snapshot()).toEqual(before);
	});

	test("discovers the Git catalog despite a local workspace marker and a missing local doc-root", async () => {
		resetServerApp();
		writeFileSync(join(sandbox.root, "A/workspace.yaml"), "name: local workspace\n");
		unlinkSync(join(sandbox.root, "A/.doc-root.yaml"));
		const before = snapshot();
		({ app, commands } = await startServerApp(sandbox.root));
		expect((await catalog()).props.title).toBe("Published");
		expect(await read("article.md")).toContain("first published body");
		expect(snapshot()).toEqual(before);
	});

	test("keeps committed history and text diffs despite staged binary attributes", async () => {
		const loaded = await catalog();
		const history = await loaded.repo.gvc.getCommitInfo(undefined, 20, {
			authors: null,
			beforeDate: null,
			afterDate: null,
			pathspecs: null,
		});
		expect(history.data.map((entry) => entry.oid)).toContain(first);
		const diff = await loaded.repo.gvc.diff({ compare: { type: "tree", old: first, new: second }, renames: true });
		expect(diff.hasChanges).toBe(true);
		expect(diff.added).toBe(2);
		expect(diff.deleted).toBe(2);
		expect(diff.files.map(({ path, added, deleted }) => ({ path: path.value, added, deleted }))).toEqual([
			{ path: "article.md", added: 2, deleted: 2 },
		]);
		expect(snapshot()).toEqual(beforeOpen);
		await expect(
			commands.versionControl.statuses.do({ ctx: undefined, catalogName: "A", commitOid: second }),
		).resolves.toEqual([expect.objectContaining({ path: "A/article.md" })]);
	});

	test("keeps committed text diffs available when the legacy index is damaged", async () => {
		resetServerApp();
		await RepositoryProvider.resetRepo();
		writeFileSync(join(sandbox.root, "A/.git/index"), "damaged index");
		const before = snapshot();
		({ app, commands } = await startServerApp(sandbox.root));
		const loaded = await catalog();
		const diff = await loaded.repo.gvc.diff({ compare: { type: "tree", old: first, new: second }, renames: true });
		expect(diff.hasChanges).toBe(true);
		expect(diff.added).toBe(2);
		expect(diff.deleted).toBe(2);
		expect(snapshot()).toEqual(before);
	});

	test("keeps the Git mount when the committed tree contains a submodule configuration", async () => {
		resetServerApp();
		writeFileSync(
			join(sandbox.root, "A/.gitmodules"),
			'[submodule "module"]\npath = module\nurl = ../module.git\n',
		);
		git("add", ".gitmodules");
		git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "submodules");
		await RepositoryProvider.resetRepo();
		const before = snapshot();
		({ app, commands } = await startServerApp(sandbox.root));
		expect(app.wm.current().getFileProvider().at(new Path("A")).kind).toBe("git");
		expect(await read("article.md")).toContain("first published body");
		expect(snapshot()).toEqual(before);
	});

	test("keeps healthy catalogs readable beside invalid and unborn Git directories", async () => {
		resetServerApp();
		mkdirSync(join(sandbox.root, "invalid.git"));
		execFileSync("git", ["init", "-q", join(sandbox.root, "empty")]);
		execFileSync("git", ["init", "-q", join(sandbox.root, "corrupt")]);
		writeFileSync(join(sandbox.root, "corrupt/.git/config"), "[broken");
		({ app, commands } = await startServerApp(sandbox.root));
		expect(await read("article.md")).toContain("first published body");
		for (const name of ["invalid.git", "empty", "corrupt"]) {
			const entry = app.wm.current().getAllCatalogs().get(name);
			expect(entry).toBeDefined();
			await expect(entry.upgrade("entry").load()).rejects.toThrow();
		}
	});

	test("ignores a local LFS pointer when pulling HEAD objects", async () => {
		await catalog();
		writeFileSync(
			join(sandbox.root, "A/article.md"),
			`version https://git-lfs.github.com/spec/v1\noid sha256:${"0".repeat(64)}\nsize 100\n`,
		);
		git("remote", "set-url", "origin", `file://${join(sandbox.sandbox, "missing.git")}`);
		await RepositoryProvider.resetRepo();
		const before = snapshot();
		await new LibGit2Commands(new Path(join(sandbox.root, "A"))).pullLfsObjects(
			undefined,
			["article.md"],
			true,
			0,
			"HEAD",
		);
		expect(await read("article.md")).toContain("first published body");
		expect(snapshot()).toEqual(before);
	});

	test("fetches published branch updates without touching the worktree, index or stash", async () => {
		const loaded = await catalog();
		const remote = join(sandbox.sandbox, "remote.git");
		execFileSync("git", ["clone", "-q", "--bare", join(sandbox.root, "A"), remote]);
		execFileSync("git", ["--git-dir", remote, "update-ref", "refs/heads/main", second]);
		git("remote", "set-url", "origin", `file://${remote}`);
		await RepositoryProvider.resetRepo();
		const before = snapshot();
		const source = {
			sourceType: SourceType.git,
			userEmail: "test@example.com",
			userName: "Test",
			domain: "local",
			token: "",
		};
		await loaded.repo.storage.fetch(source);
		await loaded.repo.storage.fetch(source, true, false);
		loaded.repo.gvc.update();
		expect(await read("article.md")).toContain("other published body");
		expect(git("rev-parse", "main")).toBe(second);
		expect(snapshot()).toMatchObject({ files: before.files, index: before.index, stash: before.stash });
	});
});
