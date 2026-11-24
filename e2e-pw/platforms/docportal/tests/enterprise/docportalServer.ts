import { env } from "@utils/utils";
import { type ChildProcess, spawn } from "child_process";
import { closeSync, mkdirSync, mkdtempSync, openSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

/**
 * A DocPortal (`apps/docportal`, built by `bun run docportal:build`) on its own, pointed at the local
 * GES stand, with a workspace folder the spec writes before the server starts — the server reads its
 * catalogs once, when the first request builds the app.
 *
 * It pulls with the workspace owner's GES token (`AUTO_PULL_TOKEN`), which is also what the webhook
 * pull uses, and accepts GitLab push hooks signed with `secret`.
 */
export type DocportalServer = { url: string; root: string; secret: string; log: string; stop: () => Promise<void> };

type Tree = { [name: string]: Tree | string };

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../../apps/docportal");

const writeTree = (root: string, tree: Tree) => {
	for (const [name, node] of Object.entries(tree)) {
		const path = join(root, name);
		if (typeof node === "string") writeFileSync(path, node);
		else {
			mkdirSync(path, { recursive: true });
			writeTree(path, node);
		}
	}
};

const waitUntilUp = async (url: string, child: ChildProcess, budgetMs: number) => {
	const deadline = Date.now() + budgetMs;
	while (Date.now() < deadline) {
		if (child.exitCode !== null) throw new Error(`DocPortal exited with ${child.exitCode}`);
		const up = await fetch(`${url}/health/liveness`).then(
			(res) => res.ok,
			() => false,
		);
		if (up) return;
		await new Promise((r) => setTimeout(r, 500));
	}
	throw new Error(`DocPortal did not answer at ${url} in ${budgetMs} ms`);
};

const settlesWithin = async (promise: Promise<void>, budgetMs: number) => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timedOut = new Promise<boolean>((r) => {
		timer = setTimeout(() => r(false), budgetMs);
	});
	try {
		return await Promise.race([promise.then(() => true), timedOut]);
	} finally {
		clearTimeout(timer);
	}
};

/** `overrides` replace the server's variables, as a token the tools repository refuses. */
export const startDocportal = async (tree: Tree, overrides: Record<string, string> = {}): Promise<DocportalServer> => {
	const port = Number(env("GX_E2E_DOCPORTAL_PORT"));
	const url = `http://localhost:${port}`;
	const root = mkdtempSync(join(tmpdir(), "gx-docportal-"));
	const log = join(root, "..", `${root.split("/").pop()}.log`);
	const secret = `e2e-${Date.now()}`;
	writeTree(root, tree);

	const out = openSync(log, "a");
	const child = spawn("bun", ["run", "dist/index.js", `--port=${port}`], {
		cwd: APP_DIR,
		detached: true,
		stdio: ["ignore", out, out],
		env: {
			PATH: process.env.PATH,
			HOME: process.env.HOME,
			PORT: String(port),
			ROOT_PATH: root,
			GES_URL: env("GES_URL"),
			AUTO_PULL_TOKEN: env("WORKSPACE_OWNER_USER_TOKEN"),
			WEBHOOK_SECRET: secret,
			// The stand's Caddy signs with its own local CA, which neither Node nor the native git trusts.
			NODE_TLS_REJECT_UNAUTHORIZED: "0",
			DISABLE_SSL_CERT_CHECK: "1",
			...overrides,
		},
	});

	// Without a pid the spawn itself failed, and such a child never emits `exit`.
	const exited = child.pid ? new Promise<void>((r) => child.once("exit", () => r())) : Promise.resolve();
	// A process a signal killed keeps `exitCode` at null, and its group id may already belong to another process.
	const running = () => child.exitCode === null && child.signalCode === null;
	const signalGroup = (signal: NodeJS.Signals) => {
		if (!child.pid || !running()) return;
		try {
			process.kill(-child.pid, signal);
		} catch (e) {
			// The group died after the check above and before Node reaped it.
			if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
		}
	};

	// The next DocPortal takes the same port, so `stop` returns only once this process is gone: `bun run <file>`
	// runs the server in the spawned process itself, and its exit is what frees the port.
	const stop = async () => {
		signalGroup("SIGTERM");
		if (!(await settlesWithin(exited, 10_000))) {
			signalGroup("SIGKILL");
			if (!(await settlesWithin(exited, 5_000)))
				throw new Error(`DocPortal ${child.pid} did not exit after SIGKILL, log: ${log}`);
		}
		closeSync(out);
		rmSync(root, { recursive: true, force: true });
	};

	try {
		await waitUntilUp(url, child, 60_000);
	} catch (e) {
		await stop();
		throw e;
	}
	return { url, root, secret, log, stop };
};

/** A GitLab "Push Hook" for `repositoryUrl`, as GitLab sends it after a push to `master`. */
export const sendPushHook = async (server: DocportalServer, repositoryUrl: string): Promise<unknown> => {
	const res = await fetch(`${server.url}/api/webhook`, {
		method: "POST",
		headers: { "Content-Type": "application/json", "X-Gitlab-Event": "Push Hook", "X-Gitlab-Token": server.secret },
		body: JSON.stringify({
			object_kind: "push",
			ref: "refs/heads/master",
			project: { git_http_url: repositoryUrl, git_ssh_url: "" },
		}),
	});
	if (!res.ok) throw new Error(`webhook answered ${res.status}: ${await res.text()}`);
	return await res.json();
};
