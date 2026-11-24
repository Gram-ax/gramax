import { randomBytes } from "node:crypto";
import { createServer, request } from "node:http";
import { createDefaultCredentials, setStorageViaApi } from "@docportal/utils";
import { test as baseTest, expect } from "@playwright/test";
import { CATALOG_OPEN } from "@utils/budgets";
import { gitSource, startMockGitHost } from "@utils/videoStream/mockGitHost";
import { openArticle, startDocportal } from "./video-stream/portal";

const test = baseTest.extend<object, { portal: Awaited<ReturnType<typeof startDocportal>> }>({
	portal: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires an object pattern for fixture dependencies
		async ({}, use, workerInfo) => {
			const port = Number(new URL(workerInfo.project.use.baseURL as string).port) + 1 + workerInfo.parallelIndex;
			const portal = await startDocportal(port, {
				COOKIE_SECRET: randomBytes(32).toString("hex"),
				GRAMAX_LOG_LEVEL: "off",
				RUST_LOG: "error",
			});
			try {
				await use(portal);
			} finally {
				await portal.stop();
			}
		},
		{ scope: "worker" },
	],
});

for (const subscribeLate of [false, true]) {
	const title = subscribeLate
		? "an anonymous home drops a clone removed before its progress subscription"
		: "an anonymous home updates its clone card when the clone finishes";
	test(title, async ({ browser, portal }, testInfo) => {
		const baseURL = portal.baseURL;
		const host = await startMockGitHost();
		const name = `anonymous-progress-${testInfo.workerIndex}-${Math.random().toString(36).slice(2, 8)}`;
		const title = `Ready ${name}`;
		host.addRepository(`gx/${name}`, {
			".doc-root.yaml": `title: ${title}\n`,
			"article.md": "# Hello\n",
		});

		let release: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let started: () => void;
		const cloning = new Promise<void>((resolve) => {
			started = resolve;
		});
		const proxy = createServer(async (req, res) => {
			started();
			await gate;
			const upstream = request(
				`http://${host.domain}${req.url}`,
				{ method: req.method, headers: req.headers },
				(answer) => {
					res.writeHead(answer.statusCode, answer.headers);
					answer.pipe(res);
				},
			);
			upstream.on("error", () => {
				res.writeHead(502);
				res.end();
			});
			req.pipe(upstream);
		});
		const port = Number(new URL(testInfo.project.use.baseURL as string).port) + 5 + testInfo.parallelIndex;
		await new Promise<void>((resolve, reject) => {
			proxy.once("error", reject);
			proxy.listen(port, "127.0.0.1", resolve);
		});
		const admin = await browser.newContext({ baseURL });
		const reader = await browser.newContext({ baseURL });
		const adminPage = await admin.newPage();
		const removeCatalog = () =>
			adminPage.evaluate(
				async (catalogName) =>
					(await fetch(`/api/catalog/remove?catalogName=${encodeURIComponent(catalogName)}`)).ok,
				name,
			);
		let cloneStarted = false;
		let allowSubscription: () => void = () => {};
		try {
			const login = await admin.request.post("/api/auth/assert", { data: createDefaultCredentials() });
			expect(login.ok()).toBe(true);
			const source = { ...gitSource(host), domain: `127.0.0.1:${port}` };
			await setStorageViaApi(adminPage, source, baseURL);
			await adminPage.goto(baseURL);
			const clone = await adminPage.evaluate(
				async ({ name, source }) => {
					const response = await fetch(`/api/storage/startClone?path=${name}&isBare=true`, {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({
							data: { group: "gx", name, source, url: `http://${source.domain}/gx/${name}.git` },
						}),
					});
					return response.ok;
				},
				{ name, source },
			);
			expect(clone).toBe(true);
			cloneStarted = true;
			await cloning;

			const page = await reader.newPage();
			if (subscribeLate) {
				const subscriptionGate = new Promise<void>((resolve) => {
					allowSubscription = resolve;
				});
				await page.route("**/api/operations/watch", async (route) => {
					await subscriptionGate;
					await route.continue();
				});
			}
			const waitForProgress = () =>
				page.waitForResponse((response) => new URL(response.url()).pathname === "/api/operations/watch");
			const progress = subscribeLate ? null : waitForProgress();
			await page.goto("/");
			await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible();
			if (subscribeLate) {
				release();
				await openArticle(adminPage, `${baseURL}/${name}/article`, "Hello");
				const removed = await removeCatalog();
				expect(removed).toBe(true);
				cloneStarted = false;
				const resumedProgress = waitForProgress();
				allowSubscription();
				expect((await resumedProgress).status()).toBe(200);
				await expect(page.getByRole("button", { name: new RegExp(name) })).toHaveCount(0);
			} else {
				expect((await progress).status()).toBe(200);
				release();
				await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible({
					timeout: CATALOG_OPEN,
				});
			}
		} finally {
			release();
			allowSubscription();
			await reader.close();
			try {
				if (cloneStarted) {
					const removed = await removeCatalog();
					expect(removed).toBe(true);
				}
			} finally {
				await admin.close();
				proxy.closeAllConnections();
				await new Promise<void>((resolve) => proxy.close(() => resolve()));
				await host.close();
			}
		}
	});
}
