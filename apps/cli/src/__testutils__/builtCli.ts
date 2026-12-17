import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	accessSync,
	closeSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
	writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";

export const CLI_DIR = resolve(__dirname, "../..");
export const CLI_DIST = join(CLI_DIR, "dist");
export const CLI = join(CLI_DIST, "index.js");

const RUN_STAMP = join(CLI_DIST, ".test-run");
// Must live outside CLI_DIST: Vite's `clean-dist-except` plugin wipes CLI_DIST at build start.
const BUILD_LOCK = join(
	tmpdir(),
	`gramax-cli-build-${createHash("sha256").update(CLI_DIST).digest("hex").slice(0, 12)}.lock`,
);
const BUILD_TIMEOUT_MS = 10 * 60_000;

const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const readText = (path: string) => {
	try {
		return readFileSync(path, "utf8");
	} catch {
		return null;
	}
};

const isAlive = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
};

const tryTakeBuildLock = () => {
	try {
		const fd = openSync(BUILD_LOCK, "wx");
		try {
			writeSync(fd, String(process.pid));
		} finally {
			closeSync(fd);
		}
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
		const holder = Number(readText(BUILD_LOCK));
		// An empty lock is one its holder is still writing.
		if (holder && !isAlive(holder)) rmSync(BUILD_LOCK, { force: true });
		return false;
	}
};

// Jest runs suites in parallel workers: one of them builds, the rest wait for its stamp.
const withBuildLock = (build: () => void) => {
	const deadline = Date.now() + BUILD_TIMEOUT_MS;
	while (!tryTakeBuildLock()) {
		if (Date.now() > deadline) throw new Error(`The CLI build did not end in time; remove ${BUILD_LOCK} if stale`);
		sleep(1000);
	}
	try {
		build();
	} finally {
		rmSync(BUILD_LOCK, { force: true });
	}
};

/** Builds `apps/cli/dist` once per test run, so every suite runs the CLI of the current sources. */
export const prepareBuiltCli = () => {
	if (process.env.GRAMAX_PREBUILT_CLI === "1") {
		accessSync(CLI);
		return;
	}

	const runId = process.env.GRAMAX_TEST_RUN_ID;
	if (!runId) throw new Error("GRAMAX_TEST_RUN_ID is not set: jest.globalSetup.js sets it for each run");

	mkdirSync(CLI_DIST, { recursive: true });
	withBuildLock(() => {
		if (readText(RUN_STAMP) === runId) return;
		// Vite's browser bundle step needs >4 GB heap; test-int sets --max-old-space-size=4096.
		const existingNodeOptions = (process.env.NODE_OPTIONS ?? "").replace(/--max-old-space-size=\S+/g, "").trim();
		const nodeOptions = existingNodeOptions
			? `${existingNodeOptions} --max-old-space-size=8192`
			: "--max-old-space-size=8192";
		const result = spawnSync("bun", ["run", "--cwd", CLI_DIR, "build"], {
			encoding: "utf8",
			maxBuffer: 50 * 1024 * 1024,
			env: { ...process.env, NODE_OPTIONS: nodeOptions },
		});
		if (result.status !== 0 || result.error) {
			const reason = result.error
				? result.error.message
				: result.signal
					? `signal ${result.signal}`
					: `exit code ${result.status}`;
			const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.slice(-4000);
			throw new Error(`CLI build failed (${reason}):\n${output}`);
		}
		writeFileSync(RUN_STAMP, runId);
	});
};

export const writeArticle = (path: string, title: string, body: string) => {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `---\ntitle: ${title}\n---\n\n${body}\n`);
};

/** `gramax-cli build` of `source` into `out`; throws with the CLI's output when it fails. */
export const buildSite = (source: string, out: string, args: string[] = []) => {
	const result = spawnSync("node", [CLI, "build", "-s", source, "-d", out, "--skip-check", ...args], {
		encoding: "utf8",
	});
	if (result.status !== 0)
		throw new Error(`CLI build failed with status ${result.status}:\n${result.stdout}${result.stderr}`);
};

/** The files under `from` that `keep` takes, relative to `out`; the app's own versioned assets are left out. */
export const listSiteFiles = (out: string, from: string, keep: (name: string) => boolean): string[] => {
	const walk = (dir: string): string[] =>
		readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) return entry.name === "versioned-assets" ? [] : walk(path);
			return keep(entry.name) ? [relative(out, path)] : [];
		});
	return walk(from).sort();
};
