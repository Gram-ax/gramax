/** @jest-environment node */

import ApplicationCache from "@app/cache/ApplicationCache";
import { getConfig } from "@app/config/AppConfig";
import { articleMd, createSandbox, docRoot, resetServerApp, startServerApp } from "@app/test/serverAccess";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import FileStructureEventHandlers from "@core/FileStructue/events/FileStuctureEventHandlers";
import FileStructure from "@core/FileStructue/FileStructure";
import OperationRegistry from "@core/Operations/OperationRegistry";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import t from "@ext/localization/locale/translate";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { execFileSync } from "child_process";
import { readFileSync, renameSync, unlinkSync, writeFileSync } from "fs";
import { join } from "path";

describe("DocPortal Git opening compatibility", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let first: string;
	let second: string;

	const git = (...args: string[]) =>
		execFileSync("git", args, { cwd: join(sandbox.root, "A") })
			.toString()
			.trim();
	const commit = (message: string) => {
		git("add", "-A");
		git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", message);
		return git("rev-parse", "HEAD");
	};
	const write = (file: string, text: string) => writeFileSync(join(sandbox.root, "A", file), text);

	beforeEach(() => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("Published"),
			"A/article.md": articleMd("Published", "published body"),
			"A/version.md": articleMd("Version", "main branch"),
			"A/deleted.md": articleMd("Deleted"),
		});
		git("init", "-q", "-b", "main");
		first = commit("first");
		git("checkout", "-qb", "other");
		write("version.md", articleMd("Version", "other branch"));
		second = commit("second");
		git("checkout", "-q", "main");
		git("remote", "add", "origin", "https://example.com/team/catalog");
	});

	afterEach(async () => {
		resetServerApp();
		await RepositoryProvider.resetRepo();
		sandbox.dispose();
	});

	test("opens a true bare catalog with branch trees, history and committed diffs", async () => {
		execFileSync("git", ["clone", "--bare", join(sandbox.root, "A"), join(sandbox.root, "B.git")], {
			stdio: "pipe",
		});
		renameSync(join(sandbox.root, "A"), join(sandbox.sandbox, "seed"));
		const { app } = await startServerApp(sandbox.root);
		const loaded = await app.wm.current().getContextlessCatalog("B.git");
		const fp = app.wm.current().getFileProvider();

		expect(loaded.repo.isBare).toBe(true);
		expect(fp.at(new Path("B.git")).kind).toBe("git");
		expect(await fp.read(new Path("B.git/version.md"))).toContain("main branch");
		await loaded.repo.checkout({ data: undefined, branch: "other" });
		expect(await fp.read(new Path("B.git/version.md"))).toContain("other branch");
		const filters = { authors: null, beforeDate: null, afterDate: null, pathspecs: null };
		expect((await loaded.repo.gvc.getCommitInfo(undefined, 20, filters)).data.map((entry) => entry.oid)).toEqual(
			expect.arrayContaining([first, second]),
		);
		const diff = await loaded.repo.gvc.diff({ compare: { type: "tree", old: first, new: second }, renames: true });
		expect(diff.files.map((file) => file.path.value)).toEqual(["version.md"]);
	});

	test("keeps editor workdirs writable and preserves normal dirty branch checkout", async () => {
		const { app } = await startServerApp(sandbox.root);
		expect((await app.wm.current().getContextlessCatalog("A")).repo.isBare).toBe(true);
		resetServerApp();
		await RepositoryProvider.resetRepo();

		write("article.md", articleMd("Local", "unpublished body"));
		write("local.md", articleMd("Local only"));
		write(".gitattributes", "*.md text eol=lf\n");
		git("add", ".gitattributes");
		unlinkSync(join(sandbox.root, "A/deleted.md"));

		const fp = MountFileProvider.fromDefault(new Path(sandbox.root));
		const fs = new FileStructure(fp, false);
		new FileStructureEventHandlers(fs).mount();
		const loaded = await fs.getCatalogByPath(new Path("A"));
		const rp = new RepositoryProvider(
			{ ...getConfig(), isReadOnly: false },
			new OperationRegistry(),
			new ApplicationCache(),
		);
		const repo = await rp.getRepositoryByPath(new Path("A"), fp);
		loaded.setRepository(repo, false);

		expect(repo).toBeInstanceOf(WorkdirRepository);
		expect(repo.isBare).toBe(false);
		expect(fp.at(new Path("A")).kind).toBe("disk");
		expect(await fp.read(new Path("A/article.md"))).toContain("unpublished body");
		expect(loaded.findItemByItemPath(new Path("A/local.md"))).toBeDefined();
		expect(loaded.findItemByItemPath(new Path("A/deleted.md"))).toBeNull();
		expect((await repo.gvc.getChanges("index")).map((change) => change.path.value)).toContain(".gitattributes");
		expect((await repo.gvc.getChanges("workdir")).map((change) => change.path.value)).toEqual(
			expect.arrayContaining(["article.md", "deleted.md", "local.md"]),
		);

		const data = { sourceType: SourceType.git, userName: "Test", userEmail: "test@example.com", isInvalid: true };
		await expect(repo.checkout({ data, branch: "other", transferChanges: false })).rejects.toThrow(
			t("git.checkout.error.local-changes-present"),
		);
		expect(git("branch", "--show-current")).toBe("main");
		await repo.checkout({ data, branch: "other", transferChanges: true });
		expect(git("branch", "--show-current")).toBe("other");
		expect(readFileSync(join(sandbox.root, "A/version.md"), "utf8")).toContain("other branch");
		expect(await fp.read(new Path("A/article.md"))).toContain("unpublished body");
		expect(await fp.read(new Path("A/local.md"))).toContain("Local only");
		expect(await fp.exists(new Path("A/deleted.md"))).toBe(false);
	});

	test("keeps healthy editor catalogs available beside a corrupt Git configuration", async () => {
		execFileSync("git", ["init", "-q", join(sandbox.root, "corrupt")]);
		writeFileSync(join(sandbox.root, "corrupt/.git/config"), "[broken");
		const fp = MountFileProvider.fromDefault(new Path(sandbox.root));
		const fs = new FileStructure(fp, false);
		new FileStructureEventHandlers(fs).mount();
		const entries = await fs.getCatalogEntries();
		expect(entries.map((entry) => entry.name)).toEqual(expect.arrayContaining(["A", "corrupt"]));
		const rp = new RepositoryProvider(
			{ ...getConfig(), isReadOnly: false },
			new OperationRegistry(),
			new ApplicationCache(),
		);
		expect(await rp.getRepositoryByPath(new Path("corrupt"), fp)).toBeInstanceOf(BrokenRepository);
		expect(await rp.getRepositoryByPath(new Path("A"), fp)).toBeInstanceOf(WorkdirRepository);
	});
});
