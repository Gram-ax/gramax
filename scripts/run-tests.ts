#!/usr/bin/env bun
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { type Subprocess, spawn } from "bun";
import { acquireMachineLock, type MachineLock } from "./testRunner/machineLock";
import {
	canInspectProcesses,
	describeProcess,
	isAlive,
	listenerPids,
	type ProcessInfo,
	portAnswers,
	sameDirectory,
	stopProcess,
} from "./testRunner/processes";
import { isMockServer, judgeStartedServer } from "./testRunner/startedServer";

const require = createRequire(import.meta.url);
const { testGitCatalogUtils } = require("../core/extensions/git/test/testGitCatalogUtils") as {
	testGitCatalogUtils: { initGit: () => void; removeGit: () => void };
};

const ROOT = process.cwd();
const FIXTURES_PATH = join(ROOT, "core/extensions/git/test/fixtures");
const MOCK_SERVER_PID_FILE = "git-http-mock-server.pid";
const MOCK_SERVER_PID = join(FIXTURES_PATH, MOCK_SERVER_PID_FILE);
const JEST_BIN = join(ROOT, "node_modules/.bin/jest");
const BUN_NODE_SHIM = join(ROOT, "scripts/jest/bunNodeShim.js");
const MOCK_SERVER_BIN = join(ROOT, "node_modules/.bin/git-http-mock-server");
const MOCK_SERVER_SCRIPT = join(ROOT, "node_modules/git-http-mock-server/bin.js");
// bin.js reads the same variable, with the same default.
const MOCK_SERVER_PORT = Number(process.env.GIT_HTTP_MOCK_SERVER_PORT || 8174);
// The lock the team's `lockf` wrappers take, so wrapped runs and plain ones queue together.
const MOCK_SERVER_LOCK = "/tmp/gramax-test-mock-server.lock";

process.env.ROOT_PATH = join(ROOT, "app/test/docs");
process.env.PRODUCTION = "false";
process.env.VITE_ENVIRONMENT = "test";
// OTel spans go straight to stderr (not via console), so jest's console muting doesn't catch them — in CI int tests blew the 4 MB job-log limit.
if (!process.env.DEBUG_JEST) process.env.GRAMAX_LOG_LEVEL = "off";

const TEST_TYPES: Record<string, { match: string; env?: Record<string, string> }> = {
	unit: { match: "**/*.unit.test.ts?(x)" },
	int: { match: "**/*.int.test.ts?(x)" },
	ges: { match: "**/*.ges.test.ts", env: { JEST_INCLUDE_GES: "1", NODE_TLS_REJECT_UNAUTHORIZED: "0" } },
};

const rawArgs = process.argv.slice(2);
const noServerIdx = rawArgs.findIndex((a) => a === "--no-server" || a === "-n");
const useServer = noServerIdx === -1;
if (!useServer) rawArgs.splice(noServerIdx, 1);

const jestArgs = ["--reporters=default", "--reporters=jest-junit", "--ci", "--runInBand", "--forceExit", "-u"];
const type = rawArgs[0] ? TEST_TYPES[rawArgs[0]] : undefined;
if (type) {
	jestArgs.push("--testMatch", type.match);
	if (type.env) Object.assign(process.env, type.env);
	rawArgs.shift();
}
jestArgs.push(...rawArgs);

// `node_modules/.bin/jest` starts with `#!/usr/bin/env node`. Where `node` is bun (the
// oven/bun image symlinks it), jest needs a preload shim to start at all — so run it
// through this bun explicitly. Real node: leave the shebang alone.
const nodeIsBun = (): boolean => {
	try {
		const probe = Bun.spawnSync(["node", "--version"]);
		return !/^v\d+\./.test(probe.stdout.toString().trim());
	} catch {
		return true; // no node at all — bun is what we have
	}
};

const jestCommand = (args: string[]): string[] =>
	nodeIsBun() ? [process.execPath, "--preload", BUN_NODE_SHIM, JEST_BIN, ...args] : [JEST_BIN, ...args];

const MOCK_SERVER_LOCK_WAIT_MS = 60 * 60_000;
const MOCK_SERVER_START_WAIT_MS = 10_000;

class RunAbort extends Error {}

const servesOurFixtures = (proc: ProcessInfo): boolean => proc.cwd !== null && sameDirectory(proc.cwd, FIXTURES_PATH);
const portListeners = (): ProcessInfo[] | null =>
	listenerPids(MOCK_SERVER_PORT)
		?.map(describeProcess)
		.filter((listener) => isAlive(listener.pid)) ?? null;

async function stopOwnMockServer(): Promise<void> {
	if (existsSync(MOCK_SERVER_PID)) {
		const pid = parseInt(readFileSync(MOCK_SERVER_PID, "utf8").trim(), 10);
		const isLiveDaemon =
			Number.isFinite(pid) && isAlive(pid) && (!canInspectProcesses || isMockServer(describeProcess(pid)));
		// `start` daemonises into its own process group, and its listening child outlives a kill of the daemon alone.
		if (isLiveDaemon) await stopProcess(pid, { group: true });
		try {
			unlinkSync(MOCK_SERVER_PID);
		} catch {}
	}
	for (const listener of portListeners() ?? [])
		if (isMockServer(listener) && servesOurFixtures(listener)) await stopProcess(listener.pid);
}

const forgetForeignDaemon = (listener: ProcessInfo): void => {
	if (listener.cwd === null || listener.ppid === null || servesOurFixtures(listener)) return;
	const pidFile = join(listener.cwd, MOCK_SERVER_PID_FILE);
	try {
		if (readFileSync(pidFile, "utf8").trim() === String(listener.ppid)) unlinkSync(pidFile);
	} catch {}
};

async function waitForFreePort(): Promise<void> {
	const deadline = Date.now() + 3000;
	while ((portListeners()?.length ?? 0) > 0 || (await portAnswers(MOCK_SERVER_PORT))) {
		if (Date.now() > deadline)
			throw new RunAbort(
				`port ${MOCK_SERVER_PORT} is still taken; see \`lsof -nP -iTCP:${MOCK_SERVER_PORT} -sTCP:LISTEN\``,
			);
		await Bun.sleep(100);
	}
}

async function clearMockServerPort(): Promise<void> {
	await stopOwnMockServer();
	const listeners = portListeners();
	if (listeners === null) {
		if (await portAnswers(MOCK_SERVER_PORT))
			throw new RunAbort(`port ${MOCK_SERVER_PORT} is taken, and this platform cannot tell by whom`);
		return;
	}
	for (const listener of listeners) {
		if (!isMockServer(listener))
			throw new RunAbort(
				`git-http-mock-server needs port ${MOCK_SERVER_PORT}, but pid ${listener.pid} holds it: ${listener.command ?? "a process this user cannot inspect"}`,
			);
		console.error(
			`run-tests: stopping git-http-mock-server pid ${listener.pid} left over in ${listener.cwd ?? "an unknown directory"}`,
		);
		await stopProcess(listener.pid);
		forgetForeignDaemon(listener);
	}
	await waitForFreePort();
}

async function waitForOwnMockServer(): Promise<void> {
	const deadline = Date.now() + MOCK_SERVER_START_WAIT_MS;
	while (Date.now() < deadline) {
		// Asked before listing: once the port answers, its socket is already in the owner's descriptor table.
		const answers = await portAnswers(MOCK_SERVER_PORT);
		const verdict = judgeStartedServer(answers, portListeners(), servesOurFixtures);
		if (verdict.kind === "foreign")
			throw new RunAbort(
				`git-http-mock-server could not take port ${MOCK_SERVER_PORT}: pid ${verdict.listener.pid} holds it (${verdict.listener.command}, in ${verdict.listener.cwd ?? "?"})`,
			);
		if (verdict.kind === "unattributed")
			console.error(
				`run-tests: port ${MOCK_SERVER_PORT} answers, but this user cannot see which process listens on it; assuming it is the git-http-mock-server just started`,
			);
		if (verdict.kind !== "not-listening") return;
		await Bun.sleep(100);
	}
	throw new RunAbort(
		`git-http-mock-server did not start listening on port ${MOCK_SERVER_PORT} within ${MOCK_SERVER_START_WAIT_MS / 1000} s; run \`node ${MOCK_SERVER_SCRIPT}\` in ${FIXTURES_PATH} to see why`,
	);
}

async function startMockServer(): Promise<void> {
	const exitCode = await spawn([MOCK_SERVER_BIN, "start"], {
		cwd: FIXTURES_PATH,
		stdout: "inherit",
		stderr: "inherit",
	}).exited;
	if (exitCode !== 0) throw new RunAbort(`git-http-mock-server start exited with code ${exitCode}`);
	await waitForOwnMockServer();
}

const removeGitFixtures = (label: string): void => {
	try {
		testGitCatalogUtils.removeGit();
	} catch (e) {
		console.warn(`${label}: removeGit failed:`, e);
	}
};

let jest: Subprocess | null = null;
let lock: MachineLock | null = null;
let ownsFixtures = false;
let cleanupRun: Promise<void> | null = null;

async function runCleanup(): Promise<void> {
	if (jest && jest.exitCode === null) {
		jest.kill("SIGTERM");
		await Promise.race([jest.exited, Bun.sleep(2000)]);
		if (jest.exitCode === null) jest.kill("SIGKILL");
	}
	if (ownsFixtures) {
		await stopOwnMockServer();
		removeGitFixtures("cleanup");
	}
	lock?.release();
}

// Ctrl+C reaches both the signal handler and the main flow (jest exits too); both must wait for one cleanup.
const cleanup = (): Promise<void> => (cleanupRun ??= runCleanup());

for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
	process.on(sig, () => void cleanup().then(() => process.exit(130)));
}

let exitCode = 1;
try {
	if (useServer) {
		lock = await acquireMachineLock(MOCK_SERVER_LOCK, {
			timeoutMs: MOCK_SERVER_LOCK_WAIT_MS,
			onWait: (holders) => console.error(`run-tests: waiting for ${MOCK_SERVER_LOCK}, held by ${holders}`),
			onUnavailable: (reason) => console.error(`run-tests: running without ${MOCK_SERVER_LOCK}: ${reason}`),
		});
		ownsFixtures = true;
		await clearMockServerPort();
		removeGitFixtures("preflight");
		await startMockServer();
		testGitCatalogUtils.initGit();
	}

	if (!cleanupRun) {
		jest = spawn(jestCommand(jestArgs), {
			stdin: "inherit",
			stdout: "inherit",
			stderr: "inherit",
			env: process.env,
		});
		exitCode = await jest.exited;
	}
} catch (e) {
	console.error(e instanceof RunAbort ? `run-tests: ${e.message}` : e);
} finally {
	await cleanup();
}

process.exit(exitCode);
