import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDefaultCredentials, setStorageViaApi } from "@docportal/utils";
import { type Browser, expect, type Page } from "@playwright/test";
import { CATALOG_OPEN } from "@utils/budgets";
import { isolatedPortalDir } from "@utils/isolatedPortal";
import { gotoWhenReady } from "@utils/navigation";
import { startServer } from "@utils/server";
import { gitSource, type MockGitHost } from "@utils/videoStream/mockGitHost";

const API_TIMEOUT = 30_000;

const asAdmin = async <T>(browser: Browser, baseURL: string, act: (page: Page) => Promise<T>): Promise<T> => {
	const admin = await browser.newContext();
	try {
		const page = await admin.newPage();
		// The shared helper takes the local action timeout of 1.2 s, which a portal busy with other workers' clones misses.
		const login = await page.request.post(`${baseURL}/api/auth/assert`, {
			data: createDefaultCredentials(),
			timeout: API_TIMEOUT,
		});
		expect(login.ok(), "the admin signs in").toBe(true);
		return await act(page);
	} finally {
		await admin.close();
	}
};

/**
 * Has the portal at `baseURL` clone `group/name` of `host` as its admin does — a bare clone, as the portal's clone
 * dialog makes one — with the host's token as the portal's git source. Resolves once `article` of the catalog opens,
 * so a test does not spend its own time on the clone.
 */
export const cloneIntoPortal = (
	browser: Browser,
	baseURL: string,
	host: MockGitHost,
	repo: { group: string; name: string },
	article: { path: string; title: string },
	options: { path?: string; branch?: string } = {},
) =>
	asAdmin(browser, baseURL, async (page) => {
		const catalogPath = options.path ?? repo.name;
		const query = new URLSearchParams({ path: catalogPath, isBare: "true" });
		if (options.branch) query.set("branch", options.branch);
		const source = gitSource(host);
		await setStorageViaApi(page, source, baseURL);
		const clone = await page.request.post(`${baseURL}/api/storage/startClone?${query}`, {
			data: { data: { ...repo, source, url: `http://${host.domain}/${repo.group}/${repo.name}.git` } },
			timeout: API_TIMEOUT,
		});
		expect(clone.ok(), await clone.text()).toBe(true);
		await openArticle(page, `${baseURL}/${catalogPath}/${article.path}`, article.title);
	});

/** The portal outlives the run: a catalog a test cloned is taken off it once the test is over. */
export const removeFromPortal = (browser: Browser, baseURL: string, name: string) =>
	asAdmin(browser, baseURL, async (page) => {
		const removed = await page.request.get(`${baseURL}/api/catalog/remove?catalogName=${name}`, {
			timeout: API_TIMEOUT,
		});
		expect(removed.ok(), await removed.text()).toBe(true);
	});

/** Opens an article, retrying while the portal may still be cloning its catalog: the title shows once it is done. */
export const openArticle = async (page: Page, url: string, title: string) => {
	await expect(async () => {
		await gotoWhenReady(page, url);
		await expect(page.getByRole("heading", { name: title, exact: true }).first()).toBeVisible({ timeout: 5000 });
	}).toPass({ timeout: CATALOG_OPEN });
};

/** A Bun portal of its own, started from the build with `env` on top of what `docportal:start` sets. */
export const startDocportal = async (port: number, env: Record<string, string>) => {
	const { login, password } = createDefaultCredentials();
	const baseURL = `http://127.0.0.1:${port}`;
	const cwd = isolatedPortalDir();
	const rootPath = mkdtempSync(join(tmpdir(), "gx-e2e-docportal-"));
	const removeData = () => rmSync(rootPath, { recursive: true, force: true });
	const server = await startServer({
		name: "the second docportal",
		command: ["bun", "run", "dist/index.js", `--port=${port}`],
		cwd,
		env: {
			...process.env,
			PORT: String(port),
			COOKIE_SECRET: randomBytes(32).toString("hex"),
			ROOT_PATH: rootPath,
			ADMIN_LOGIN: login,
			ADMIN_PASSWORD: password,
			...env,
		},
		ready: { url: baseURL, status: 200 },
	}).catch((error) => {
		removeData();
		throw error;
	});

	return {
		baseURL,
		pid: server.pid,
		log: server.log,
		exitStatus: server.exitStatus,
		stop: () => server.stop().finally(removeData),
	};
};
