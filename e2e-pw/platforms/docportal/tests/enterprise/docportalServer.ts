import { expect, type Page } from "@playwright/test";
import { SSO_LOGIN } from "@utils/budgets";
import { isolatedPortalDir } from "@utils/isolatedPortal";
import { env } from "@utils/utils";
import { type ChildProcess, spawn } from "child_process";
import { randomBytes } from "crypto";
import { closeSync, mkdirSync, mkdtempSync, openSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { getWorkspaceOwnerToken } from "./workspaceOwnerToken";

/**
 * A DocPortal (`apps/docportal`, built by `bun run docportal:build`) on its own, pointed at the local
 * GES stand, with a workspace folder the spec writes before the server starts — the server reads its
 * catalogs once, when the first request builds the app.
 *
 * It pulls with the workspace owner's GES token (`AUTO_PULL_TOKEN`), which is also what the webhook
 * pull uses, and accepts GitLab push hooks signed with `secret`. `WORKSPACE_OWNER_USER_TOKEN` sets the token; without it
 * the stand gives one for its test account of the owner.
 */
export type DocportalServer = { url: string; root: string; secret: string; log: string; stop: () => Promise<void> };

type Tree = { [name: string]: Tree | string };

// Where the stand of the run keeps the log of GES (`scripts/enterprise/test-e2e/start-enterprise.sh`), and what CI keeps on a failure.
const LOG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../report/server-logs");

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

/**
 * `overrides` replace the server's variables, as a token the tools repository refuses. `prepare` runs on
 * the written folder before the server starts, for what must exist by the time it reads its catalogs.
 */
export const startDocportal = async (
	tree: Tree,
	overrides: Record<string, string> = {},
	prepare?: (root: string) => void,
): Promise<DocportalServer> => {
	const port = Number(env("GX_E2E_DOCPORTAL_PORT"));
	const url = `http://localhost:${port}`;
	// Before the folder and the log: a stand that gives no token leaves nothing behind, as `stop` is not there yet.
	const gesUrl = env("GES_URL");
	const autoPullToken = env.optional("WORKSPACE_OWNER_USER_TOKEN") ?? (await getWorkspaceOwnerToken(`${url}/`));
	const root = mkdtempSync(join(tmpdir(), "gx-docportal-"));
	mkdirSync(LOG_DIR, { recursive: true });
	const log = join(LOG_DIR, `${root.split("/").pop()}.log`);
	const secret = `e2e-${Date.now()}`;
	try {
		writeTree(root, tree);
		prepare?.(root);
	} catch (e) {
		rmSync(root, { recursive: true, force: true });
		throw e;
	}

	const out = openSync(log, "a");
	const child = spawn("bun", ["run", "dist/index.js", `--port=${port}`], {
		cwd: isolatedPortalDir(),
		detached: true,
		stdio: ["ignore", out, out],
		env: {
			PATH: process.env.PATH,
			HOME: process.env.HOME,
			PORT: String(port),
			ROOT_PATH: root,
			GES_URL: gesUrl,
			AUTO_PULL_TOKEN: autoPullToken,
			WEBHOOK_SECRET: secret,
			COOKIE_SECRET: randomBytes(32).toString("hex"),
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

/** DocPortal signs in on the server: its login endpoint sends the browser through the GES sign-in page and back. */
export const signIn = async (page: Page, server: DocportalServer, from: string, role = "WORKSPACE_OWNER") => {
	await page.goto(`${server.url}/api/auth/login?from=${encodeURIComponent(from)}`);
	await expect(page.getByRole("heading", { name: "Test sign in" })).toBeVisible({ timeout: SSO_LOGIN });
	await page.getByRole("textbox", { name: "Username" }).fill(env(`E2E_TEST_${role}_USERNAME`));
	await page.getByLabel("Password").fill(env(`E2E_TEST_${role}_PASSWORD`));
	await page.getByRole("button", { name: "Sign in" }).click({ timeout: SSO_LOGIN });
	await page.waitForURL((url) => url.origin === server.url, { timeout: SSO_LOGIN });
};
