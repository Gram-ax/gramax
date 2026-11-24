import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	ARMED_DIRTY_FILES,
	FIXTURE_VERSION,
	type FixtureCommand,
	type FixtureIo,
	type FixtureOptions,
	fixtureDigest,
	runGithubConflictFixture,
} from "./gramax-conflict-fixture";

const git = (args: string[], cwd?: string) =>
	execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" },
	}).trim();

const createRemote = (root: string) => {
	mkdirSync(root, { recursive: true });
	const remote = join(root, "remote.git");
	git(["init", "--bare", remote]);
	return remote;
};

const cloneFixture = (remote: string, catalog: string) => {
	git(["clone", "--branch", "gramax-conflict-repro", remote, catalog]);
	git(["config", "user.name", "Fixture Test"], catalog);
	git(["config", "user.email", "fixture@example.com"], catalog);
};

const testIo: FixtureIo = {
	async exec(args, options = {}) {
		const result = spawnSync(args[0], args.slice(1), {
			cwd: options.cwd,
			encoding: "utf8",
			env: { ...process.env, ...options.env },
			input: options.stdin,
		});
		return {
			exitCode: result.status ?? 1,
			stderr: result.stderr,
			stdout: result.stdout,
		};
	},
};

const runFixture = (command: FixtureCommand, options: FixtureOptions) =>
	runGithubConflictFixture(command, options, testIo);

const FILE_PATHS = [
	".gitignore",
	".gramax/fragments/release-window.md",
	".gramax/templates/incident-report.md",
	".gramax/inbox/release-check.md",
];

/** Declaration order of the fixture, which is what the script reports. */
const ARTICLE_PATHS = [
	"collaboration/review-process.md",
	"guides/publishing.md",
	"guides/synchronization.md",
	"operations/backup-and-recovery.md",
	"guides/conflict-kinds.md",
	"guides/article-properties.md",
	"operations/on-call.md",
	"operations/retiring-articles.md",
	"guides/catalog-structure.md",
	"overview.md",
	"guides/installation-environments.md",
	"guides/update-windows.md",
	"space/ai-open-source/_index.md",
];

const MOVED_FROM = "guides/catalog-structure.md";
const MOVED_TO = "operations/catalog-structure.md";
const REMOVED = "operations/retiring-articles.md";
/** Moved by both sides to the same place, with the same properties and a differently formatted body. */
const MINE_MOVED_FROM = "space/ai-open-source/_index.md";
const MINE_MOVED_TO = "space/ai/_index.md";

/** `git status` sorts tracked paths, lists untracked ones after them, and trims nothing but the first space. */
const porcelain = (untracked: string) =>
	[
		...[...FILE_PATHS, ...ARTICLE_PATHS]
			.sort()
			.map((path) => (path === MINE_MOVED_FROM ? ` D ${path}` : ` M ${path}`)),
		`?? ${untracked}`,
	]
		.join("\n")
		.slice(1);
const dirtyArticles = porcelain("space/ai/");
const dirtyArticlesAll = porcelain(MINE_MOVED_TO);

/** Gramax stages everything before it stashes, so the article the reader moved goes in as a move. */
const stashLikeGramax = (catalog: string) => {
	git(["add", "--all"], catalog);
	git(["stash", "push", "--message", "fixture-mine"], catalog);
};

describe("github conflict fixture", () => {
	let root: string;

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "gramax-conflict-fixture-"));
	});

	afterEach(() => rmSync(root, { force: true, recursive: true }));

	test("seeds stable refs and arms, reports, and resets a throwaway catalog", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		const first = await runFixture("seed", options);
		const second = await runFixture("seed", options);

		expect(second.baseOid).toBe(first.baseOid);
		expect(second.incomingOid).toBe(first.incomingOid);
		expect(git(["ls-remote", remote, "refs/heads/gramax-conflict-repro"])).toContain(first.baseOid);
		expect(git(["ls-remote", remote, "refs/tags/gramax-conflict-base-v14"])).toContain(first.baseOid);
		expect(git(["ls-remote", remote, "refs/tags/gramax-conflict-incoming-v14"])).toContain(first.incomingOid);

		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);
		await runFixture("arm", { ...options, catalog });

		expect(git(["rev-parse", "HEAD"], catalog)).toBe(first.baseOid);
		expect(git(["rev-parse", "origin/gramax-conflict-repro"], catalog)).toBe(first.incomingOid);
		expect(git(["status", "--porcelain"], catalog)).toBe(dirtyArticles);
		expect(git(["ls-remote", remote, "refs/heads/gramax-conflict-repro"])).toContain(first.incomingOid);

		const beforeStatus = git(["status", "--porcelain=v2"], catalog);
		const status = await runFixture("status", { ...options, catalog });
		expect(status).toMatchObject({
			baseOid: first.baseOid,
			incomingOid: first.incomingOid,
			localOid: first.baseOid,
			remoteOid: first.incomingOid,
		});
		expect(git(["status", "--porcelain=v2"], catalog)).toBe(beforeStatus);

		const reset = await runFixture("reset", { ...options, catalog });
		expect(reset.localOid).toBe(first.baseOid);
		expect(reset.remoteOid).toBe(first.baseOid);
		expect(git(["rev-parse", "origin/gramax-conflict-repro"], catalog)).toBe(first.baseOid);
		expect(git(["status", "--porcelain"], catalog)).toBe("");
	});

	test("reproduces the same conflict through stash replay", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		const seeded = await runFixture("seed", options);
		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);
		const armed = await runFixture("arm", { ...options, catalog });

		stashLikeGramax(catalog);
		git(["pull", "--ff-only", "origin", "gramax-conflict-repro"], catalog);
		const replay = spawnSync("git", ["stash", "pop"], {
			cwd: catalog,
			encoding: "utf8",
			env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" },
		});

		expect(replay.status).not.toBe(0);
		expect(git(["rev-parse", "HEAD"], catalog)).toBe(seeded.incomingOid);
		expect(readFileSync(join(catalog, armed.articlePaths[0]), "utf8")).toContain("<<<<<<< Updated upstream");
	});

	test("arms a realistic catalog with several conflicted articles and multiple conflicts in one article", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		await runFixture("seed", options);
		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);
		const armed = await runFixture("arm", { ...options, catalog });

		expect(armed).toMatchObject({
			articlePaths: ARTICLE_PATHS,
			dirtyFiles: ARMED_DIRTY_FILES,
		});
		expect(readFileSync(join(catalog, "guides/synchronization.md"), "utf8").length).toBeGreaterThan(1_000);

		stashLikeGramax(catalog);
		git(["pull", "--ff-only", "origin", "gramax-conflict-repro"], catalog);
		const replay = spawnSync("git", ["stash", "pop"], {
			cwd: catalog,
			encoding: "utf8",
			env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" },
		});

		expect(replay.status).not.toBe(0);
		expect(git(["diff", "--name-only", "--diff-filter=U"], catalog).split("\n")).toEqual(
			[...FILE_PATHS, ...ARTICLE_PATHS].filter((path) => path !== MOVED_FROM && path !== MINE_MOVED_FROM).sort(),
		);
		expect(readFileSync(join(catalog, MOVED_TO), "utf8")).toContain("— мое");
		expect(existsSync(join(catalog, MOVED_FROM))).toBe(false);
		const synchronization = readFileSync(join(catalog, "guides/synchronization.md"), "utf8");
		expect(synchronization.match(/^<<<<<<< /gm)).toHaveLength(3);
	});

	test("puts a property conflict inside one block, around another, and beside a body conflict", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		await runFixture("seed", options);
		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);
		await runFixture("arm", { ...options, catalog });

		stashLikeGramax(catalog);
		git(["pull", "--ff-only", "origin", "gramax-conflict-repro"], catalog);
		spawnSync("git", ["stash", "pop"], {
			cwd: catalog,
			encoding: "utf8",
			env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" },
		});

		// Both sides rewrote a key, so git splits the block and leaves its delimiters alone.
		const properties = readFileSync(join(catalog, "guides/article-properties.md"), "utf8");
		expect(properties.split("\n").slice(0, 2)).toEqual(["---", "<<<<<<< Updated upstream"]);
		expect(properties).not.toContain("<<<<<<<\n");

		// The repository took the whole block away, so git wraps it and the file starts with a marker.
		const onCall = readFileSync(join(catalog, "operations/on-call.md"), "utf8");
		expect(onCall.split("\n")[0]).toBe("<<<<<<< Updated upstream");
		expect(onCall).toContain("title: Дежурство, переименовано мной");

		// One article carrying both kinds at once, which is what a mixed article has to show.
		const review = readFileSync(join(catalog, "collaboration/review-process.md"), "utf8");
		expect(review.match(/^<<<<<<< /gm)?.length).toBeGreaterThan(1);
		expect(review).toContain("order:");
	});

	test("takes one article away on the incoming side and moves another", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		const seeded = await runFixture("seed", options);

		const base = git(["--git-dir", remote, "ls-tree", "-r", "--name-only", seeded.baseOid]).split("\n");
		const incoming = git(["--git-dir", remote, "ls-tree", "-r", "--name-only", seeded.incomingOid]).split("\n");

		expect(base).toContain(REMOVED);
		expect(incoming).not.toContain(REMOVED);

		expect(base).toContain(MOVED_FROM);
		expect(incoming).not.toContain(MOVED_FROM);
		expect(incoming).toContain(MOVED_TO);

		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);
		const armed = await runFixture("arm", { ...options, catalog });

		expect(armed.dirtyFiles).toContain(` M ${REMOVED}`);
		expect(readFileSync(join(catalog, REMOVED), "utf8")).toContain("— мое");
		expect(readFileSync(join(catalog, MOVED_FROM), "utf8")).toContain("— мое");
	});

	test("moves one article on both sides, to the same place with the same properties", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		const seeded = await runFixture("seed", options);

		const incoming = git(["--git-dir", remote, "ls-tree", "-r", "--name-only", seeded.incomingOid]).split("\n");
		expect(incoming).toContain(MINE_MOVED_TO);
		expect(incoming).not.toContain(MINE_MOVED_FROM);

		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);
		const armed = await runFixture("arm", { ...options, catalog });

		expect(armed.dirtyFiles).toEqual(expect.arrayContaining([` D ${MINE_MOVED_FROM}`, `?? ${MINE_MOVED_TO}`]));
		expect(existsSync(join(catalog, MINE_MOVED_FROM))).toBe(false);
		const mine = readFileSync(join(catalog, MINE_MOVED_TO), "utf8");
		const theirs = git(["--git-dir", remote, "show", `${seeded.incomingOid}:${MINE_MOVED_TO}`]);
		const properties = (text: string) => text.split("\n---\n")[0];
		expect(properties(mine)).toBe(properties(theirs));
		expect(mine).not.toBe(`${theirs}\n`);
	});

	test("advances the remote to a second incoming round without touching the catalog", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		await runFixture("seed", options);
		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);
		const armed = await runFixture("arm", { ...options, catalog });
		const dirtyBefore = git(["status", "--porcelain"], catalog);

		const advanced = await runFixture("advance", { ...options, catalog });

		expect(advanced.remoteOid).toBe(advanced.round2Oid);
		expect(advanced.remoteOid).not.toBe(armed.incomingOid);
		expect(git(["status", "--porcelain"], catalog)).toBe(dirtyBefore);
		expect(git(["rev-parse", "HEAD"], catalog)).toBe(armed.localOid);
	});

	test("refuses to advance a remote that is not at the first incoming round", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		await runFixture("seed", options);
		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);

		await expect(runFixture("advance", { ...options, catalog })).rejects.toThrow(/run arm first/);
	});

	test("re-arms a catalog left in the fixture conflict", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		await runFixture("seed", options);
		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);
		const armed = await runFixture("arm", { ...options, catalog });

		stashLikeGramax(catalog);
		git(["pull", "--ff-only", "origin", "gramax-conflict-repro"], catalog);
		spawnSync("git", ["stash", "pop"], {
			cwd: catalog,
			encoding: "utf8",
			env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" },
		});
		const gramaxState = join(catalog, ".git", "gramax");
		mkdirSync(join(gramaxState, "blobs"), { recursive: true });
		writeFileSync(join(gramaxState, "state.json"), '{"value":"stashConflict"}');
		writeFileSync(join(gramaxState, "conflicts.json"), '{"version":1,"files":{},"operations":{}}');
		writeFileSync(join(gramaxState, "blobs", "stale"), "stale conflict side");
		expect(git(["stash", "list"], catalog)).not.toBe("");

		await expect(runFixture("arm", { ...options, catalog })).resolves.toMatchObject({
			localOid: expect.any(String),
			remoteOid: expect.any(String),
		});
		expect(git(["status", "--porcelain"], catalog)).toBe(dirtyArticles);
		for (const articlePath of armed.articlePaths) {
			const onDisk = articlePath === MINE_MOVED_FROM ? MINE_MOVED_TO : articlePath;
			expect(readFileSync(join(catalog, onDisk), "utf8")).not.toContain("<<<<<<<");
		}
		expect(git(["stash", "list"], catalog)).toBe("");
		expect(existsSync(gramaxState)).toBe(false);
	});

	// A remote given outright is the only thing the fixture needs; the repository name exists to look
	// one up on GitHub. This is how it is pointed at GitLab.
	test("seeds and arms a remote given on its own, without a repository name", async () => {
		const remote = createRemote(root);
		const options = { remote };
		const seeded = await runFixture("seed", options);
		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);

		const armed = await runFixture("arm", { ...options, catalog });

		expect(armed.localOid).toBe(seeded.baseOid);
		expect(git(["status", "--porcelain"], catalog)).toBe(dirtyArticles);
	});

	test("refuses to arm when a fixture tag is missing", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		await runFixture("seed", options);
		const catalog = join(root, "catalog");
		cloneFixture(remote, catalog);
		git(["--git-dir", remote, "update-ref", "-d", "refs/tags/gramax-conflict-base-v14"]);

		await expect(runFixture("arm", { ...options, catalog })).rejects.toThrow(/missing fixture ref/i);
	});

	// A fixture that has been sitting on a shelf is several versions behind, and its branch is wherever
	// it was left — including at a round the migration never named. Re-seeding it must not ask anyone
	// to delete a branch by hand, least of all the repository's default one, which GitHub refuses.
	test("migrates a remote left several versions behind, wherever its branch stands", async () => {
		const remote = createRemote(root);
		const old = join(root, "old");
		mkdirSync(old);
		git(["init"], old);
		git(["config", "user.name", "Fixture Test"], old);
		git(["config", "user.email", "fixture@example.com"], old);
		for (const [content, tag] of [
			["Old base\n", "gramax-conflict-base-v2"],
			["Old incoming\n", "gramax-conflict-incoming-v2"],
			["Old round two\n", "gramax-conflict-round2-v2"],
		]) {
			writeFileSync(join(old, "article.md"), content);
			git(["add", "article.md"], old);
			git(["commit", "--message", tag], old);
			git(["tag", tag], old);
		}
		git(["push", remote, "HEAD:refs/heads/gramax-conflict-repro", "--tags"], old);
		const oldCatalog = join(root, "old-catalog");
		cloneFixture(remote, oldCatalog);

		const seeded = await runFixture("seed", { remote });
		const armed = await runFixture("arm", { catalog: oldCatalog, remote });

		expect(git(["ls-remote", remote, "refs/heads/gramax-conflict-repro"])).toContain(seeded.incomingOid);
		expect(git(["rev-parse", "HEAD"], oldCatalog)).toBe(seeded.baseOid);
		expect(armed.dirtyFiles).toEqual(ARMED_DIRTY_FILES);
	});

	test("migrates a remote from the previous stable fixture refs", async () => {
		const remote = createRemote(root);
		const legacy = join(root, "legacy");
		mkdirSync(legacy);
		git(["init"], legacy);
		git(["config", "user.name", "Fixture Test"], legacy);
		git(["config", "user.email", "fixture@example.com"], legacy);
		writeFileSync(join(legacy, "article.md"), "Legacy fixture\n");
		git(["add", "article.md"], legacy);
		git(["commit", "--message", "legacy fixture"], legacy);
		git(["tag", "gramax-conflict-base-v5"], legacy);
		git(["tag", "gramax-conflict-incoming-v5"], legacy);
		git(
			[
				"push",
				remote,
				"HEAD:refs/heads/gramax-conflict-repro",
				"refs/tags/gramax-conflict-base-v5",
				"refs/tags/gramax-conflict-incoming-v5",
			],
			legacy,
		);
		const legacyCatalog = join(root, "legacy-catalog");
		cloneFixture(remote, legacyCatalog);

		const seeded = await runFixture("seed", { remote, repo: "gram-ax/fixture" });
		const armed = await runFixture("arm", { remote, repo: "gram-ax/fixture", catalog: legacyCatalog });

		expect(git(["ls-remote", remote, "refs/heads/gramax-conflict-repro"])).toContain(seeded.incomingOid);
		expect(git(["ls-remote", remote, "refs/tags/gramax-conflict-base-v14"])).toContain(seeded.baseOid);
		expect(git(["ls-remote", remote, "refs/tags/gramax-conflict-incoming-v14"])).toContain(seeded.incomingOid);
		expect(git(["rev-parse", "HEAD"], legacyCatalog)).toBe(seeded.baseOid);
		expect(armed.dirtyFiles).toEqual(ARMED_DIRTY_FILES);
	});

	test("force-resets tracked and untracked fixture catalog changes", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		await runFixture("seed", options);

		const dirtyCatalog = join(root, "dirty");
		cloneFixture(remote, dirtyCatalog);
		writeFileSync(join(dirtyCatalog, "overview.md"), "unrelated tracked change\n");
		writeFileSync(join(dirtyCatalog, "unrelated.md"), "do not discard\n");

		await expect(runFixture("arm", { ...options, catalog: dirtyCatalog })).resolves.toMatchObject({
			dirtyFiles: ARMED_DIRTY_FILES,
		});
		expect(git(["status", "--porcelain", "--untracked-files=all"], dirtyCatalog)).toBe(dirtyArticlesAll);
		expect(readFileSync(join(dirtyCatalog, "overview.md"), "utf8")).toContain("перед каждым релизом продукта");
		expect(() => readFileSync(join(dirtyCatalog, "unrelated.md"), "utf8")).toThrow();
	});

	test("refuses a wrong branch, wrong remote, and unexpected remote tip", async () => {
		const remote = createRemote(root);
		const options = { remote, repo: "gram-ax/fixture" };
		await runFixture("seed", options);

		const branchCatalog = join(root, "branch");
		cloneFixture(remote, branchCatalog);
		git(["switch", "--create", "other"], branchCatalog);
		await expect(runFixture("arm", { ...options, catalog: branchCatalog })).rejects.toThrow(
			/gramax-conflict-repro/,
		);

		const otherRemote = createRemote(join(root, "other"));
		const remoteCatalog = join(root, "wrong-remote");
		cloneFixture(remote, remoteCatalog);
		await expect(
			runFixture("arm", { remote: otherRemote, repo: options.repo, catalog: remoteCatalog }),
		).rejects.toThrow(/remote/i);

		const tipCatalog = join(root, "tip");
		cloneFixture(remote, tipCatalog);
		writeFileSync(join(tipCatalog, "unexpected.md"), "unexpected\n");
		git(["add", "unexpected.md"], tipCatalog);
		git(["commit", "--message", "unexpected"], tipCatalog);
		git(["push", "--force", "origin", "HEAD:gramax-conflict-repro"], tipCatalog);
		git(["reset", "--hard", "gramax-conflict-base-v14"], tipCatalog);
		await expect(runFixture("arm", { ...options, catalog: tipCatalog })).rejects.toThrow(/unexpected remote/i);
	});
});

/**
 * The version in the tag names against a hash of everything those tags point at.
 *
 * A tag of one version pointing at two different trees is two catalogs both claiming to be the
 * pinned fixture, and nothing downstream can say which one a tester armed. Changing the content and
 * leaving the version alone fails here; moving both is the whole edit.
 */
test("the fixture version moves with the content it pins", () => {
	expect({ digest: fixtureDigest(), version: FIXTURE_VERSION }).toEqual({
		digest: "338bfac382b926b1",
		version: "v14",
	});
});
