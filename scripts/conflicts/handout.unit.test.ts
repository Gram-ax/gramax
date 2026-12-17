import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import build from "./buildHandout";
import { BASE_TAG, type FixtureIo, INCOMING_TAG, runGithubConflictFixture } from "./gramax-conflict-fixture";

const testIo: FixtureIo = {
	async exec(args, options = {}) {
		const result = spawnSync(args[0]!, args.slice(1), {
			cwd: options.cwd,
			encoding: "utf8",
			env: { ...process.env, ...options.env },
			input: options.stdin,
		});
		return { exitCode: result.status ?? 1, stderr: result.stderr, stdout: result.stdout };
	},
};

const git = (args: string[], cwd?: string) =>
	execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" },
	}).trim();

const describeOnPosix = process.platform === "win32" ? describe.skip : describe;

describeOnPosix("the shell fixture a tester is handed", () => {
	let root: string;
	let script: string;

	beforeEach(async () => {
		root = mkdtempSync(join(tmpdir(), "gramax-handout-"));
		script = await build(join(root, "gramax-conflict-fixture.sh"));
	});

	afterEach(() => rmSync(root, { force: true, recursive: true }));

	const run = (catalog: string, remote: string, ...extra: string[]) =>
		spawnSync("bash", [script, "--catalog", catalog, "--remote", remote, ...extra], { encoding: "utf8" });

	test("makes the catalog, the conflict and the refs behind them in one run", () => {
		const remote = join(root, "remote.git");
		git(["init", "--bare", remote]);
		const catalog = join(root, "workspace", "conflict-catalog");

		const result = run(catalog, remote);

		expect(result.stderr).toBe("");
		expect(result.status).toBe(0);
		expect(git(["rev-parse", "--abbrev-ref", "HEAD"], catalog)).toBe("gramax-conflict-repro");
		expect(git(["ls-remote", remote, "refs/tags/gramax-conflict-base-v14"])).not.toBe("");
		// My version is in the working copy, the repository's is on the branch: that is the conflict.
		expect(git(["status", "--porcelain"], catalog).split("\n").length).toBeGreaterThan(5);
		expect(git(["rev-parse", "HEAD"], catalog)).not.toBe(
			git(["rev-parse", "origin/gramax-conflict-repro"], catalog),
		);
	});

	// The two tools push the same tags; commits that differ by so much as a message are different
	// objects, and whichever ran second would be refused for pointing somewhere unexpected.
	test("builds the very same commits the TypeScript fixture does", async () => {
		const shellRemote = join(root, "shell.git");
		const nativeRemote = join(root, "native.git");
		git(["init", "--bare", shellRemote]);
		git(["init", "--bare", nativeRemote]);

		run(join(root, "workspace", "shell-catalog"), shellRemote);
		await runGithubConflictFixture("seed", { remote: nativeRemote }, testIo);

		const tags = (remote: string) =>
			git(["ls-remote", "--tags", remote, "gramax-conflict-*"])
				.split("\n")
				.map((line) => line.trim())
				.sort();

		expect(tags(shellRemote)).toEqual(tags(nativeRemote));
	});

	test("names every incoming commit after whoever wrote its own articles", () => {
		const remote = join(root, "remote.git");
		git(["init", "--bare", remote]);
		const catalog = join(root, "workspace", "conflict-catalog");
		run(catalog, remote);

		const log = (...format: string[]) =>
			git(["log", ...format, `refs/tags/${BASE_TAG}..refs/tags/${INCOMING_TAG}`], remote)
				.split("\n")
				.reverse();

		expect(log("--format=%an")).toEqual(["Денис Кольцов", "Алина Гусева", "Сергей Волков", "Марина Орлова"]);
		// Weeks apart, or the window dates every conflict the same and the reader learns nothing.
		expect(log("--format=%ad", "--date=short")).toEqual(["2026-09-29", "2026-08-11", "2026-10-05", "2026-09-16"]);
	});

	test("replays into real conflict markers", () => {
		const remote = join(root, "remote.git");
		git(["init", "--bare", remote]);
		const catalog = join(root, "workspace", "conflict-catalog");
		run(catalog, remote);

		git(["add", "--all"], catalog);
		git(["stash", "push", "--message", "mine"], catalog);
		git(["pull", "--ff-only", "origin", "gramax-conflict-repro"], catalog);
		spawnSync("git", ["stash", "pop"], { cwd: catalog, encoding: "utf8" });

		expect(readFileSync(join(catalog, "overview.md"), "utf8")).toContain("<<<<<<<");
	});

	test("starts over on a second run", () => {
		const remote = join(root, "remote.git");
		git(["init", "--bare", remote]);
		const catalog = join(root, "workspace", "conflict-catalog");
		run(catalog, remote);
		git(["add", "--all"], catalog);
		git(["stash", "push", "--message", "mine"], catalog);
		git(["pull", "--ff-only", "origin", "gramax-conflict-repro"], catalog);
		spawnSync("git", ["stash", "pop"], { cwd: catalog, encoding: "utf8" });

		const again = run(catalog, remote);

		expect(again.status).toBe(0);
		expect(readFileSync(join(catalog, "overview.md"), "utf8")).not.toContain("<<<<<<<");
		expect(git(["stash", "list"], catalog)).toBe("");
	});

	test("refuses a folder that is somebody else's repository", () => {
		const remote = join(root, "remote.git");
		git(["init", "--bare", remote]);
		const mine = join(root, "workspace");
		git(["init", mine]);
		git(["remote", "add", "origin", "https://example.com/my/work.git"], mine);

		const result = run(mine, remote);

		expect(result.status).toBe(1);
		expect(result.stderr).toContain("чужой репозиторий");
	});

	test("requires --host when --remote is omitted and never calls curl with the token", () => {
		const fakeBin = join(root, "fake-bin");
		const marker = join(root, "curl-called");
		mkdirSync(fakeBin, { recursive: true });
		const fakeCurl = join(fakeBin, "curl");
		writeFileSync(fakeCurl, `#!/bin/sh\necho "$@" > "${marker}"\nexit 0\n`);
		chmodSync(fakeCurl, 0o755);

		const result = spawnSync("bash", [script, "--catalog", join(root, "workspace", "conflict-catalog")], {
			encoding: "utf8",
			env: {
				...process.env,
				GX_FIXTURE_TOKEN: "secret-internal-token",
				PATH: `${fakeBin}:${process.env.PATH ?? ""}`,
			},
		});

		expect(result.status).toBe(1);
		expect(result.stderr).toContain("--host");
		expect(existsSync(marker)).toBe(false);
	});
});
