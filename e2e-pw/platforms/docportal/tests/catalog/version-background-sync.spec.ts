import { randomBytes } from "node:crypto";
import { type AddressInfo, createServer } from "node:net";
import { expect, test } from "@playwright/test";
import { startMockGitHost } from "@utils/videoStream/mockGitHost";
import { cloneIntoPortal, startDocportal } from "../video-stream/portal";

const repository = { group: "gx", name: "version-sync" };
const repositoryPath = `${repository.group}/${repository.name}`;
const guide = { path: "guide", title: "Version guide" };
const original = "Original version text";
const updated = "Updated version text";
const newTitle = "New version article";

const article = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}\n`;

const freePort = () =>
	new Promise<number>((resolve, reject) => {
		const probe = createServer();
		probe.once("error", reject);
		probe.listen(0, "127.0.0.1", () => {
			const { port } = probe.address() as AddressInfo;
			probe.close(() => resolve(port));
		});
	});

for (const { trigger, branch, pattern, sharedRemote } of [
	{ trigger: "auto-pull", branch: "feature/nested/guide", pattern: "feature/*" },
	{ trigger: "webhook", branch: "feature/nested/guide", pattern: "feature/*" },
	{ trigger: "webhook", branch: "feature/42", pattern: "feature/[[:digit:]]*" },
	{ trigger: "webhook", branch: "feature/é", pattern: "feature/??" },
	{ trigger: "webhook", branch: "feature/nested/guide", pattern: "feature/*", sharedRemote: true },
]) {
	const scenario = sharedRemote ? " in the second catalog for the remote" : "";
	test(`${branch} shows updated content and sidebar after ${trigger}${scenario}`, async ({ browser, page }) => {
		test.slow();
		const host = await startMockGitHost();
		let portal: Awaited<ReturnType<typeof startDocportal>> | undefined;
		try {
			host.addRepository(repositoryPath, {
				".doc-root.yaml": `title: Version sync\nlanguage: en\nversions: ["${pattern}"]\n`,
				"guide.md": article(guide.title, "Text on master"),
			});
			if (sharedRemote) {
				host.commitToBranch(repositoryPath, "stable", {
					".doc-root.yaml": 'title: Stable catalog\nlanguage: en\nversions: ["stable/*"]\n',
				});
			}
			host.commitToBranch(repositoryPath, branch, { "guide.md": article(guide.title, original) });

			const secret = randomBytes(16).toString("hex");
			portal = await startDocportal(await freePort(), {
				COOKIE_SECRET: secret,
				AUTO_PULL_INTERVAL: trigger === "auto-pull" ? "1" : "-1",
				AUTO_PULL_TOKEN: trigger === "auto-pull" ? host.token : "",
				WEBHOOK_SECRET: trigger === "webhook" ? secret : "",
				WEBHOOK_TOKEN: trigger === "webhook" ? host.token : "",
				WEBHOOK_PEERS: "",
			});
			if (sharedRemote) {
				await cloneIntoPortal(browser, portal.baseURL, host, repository, guide, {
					path: "stable-catalog",
					branch: "stable",
				});
			}
			await cloneIntoPortal(browser, portal.baseURL, host, repository, guide);

			await page.setViewportSize({ width: 1600, height: 900 });
			await page.goto(`${portal.baseURL}/${repository.name}:${encodeURIComponent(branch)}/${guide.path}`);
			const sidebar = page.getByRole("navigation", { name: "Catalog navigation" });
			const newEntry = sidebar.getByText(newTitle, { exact: true });
			await expect(page.getByText(original, { exact: true })).toBeVisible();
			await expect(sidebar.getByText(guide.title, { exact: true })).toBeVisible();
			await expect(newEntry).toHaveCount(0);

			host.commitToBranch(repositoryPath, branch, {
				"guide.md": article(guide.title, updated),
				"new.md": article(newTitle, "This page is new"),
			});
			if (trigger === "webhook") {
				const response = await page.request.post(`${portal.baseURL}/api/webhook`, {
					headers: { "X-Gitlab-Event": "Push Hook", "X-Gitlab-Token": secret },
					data: {
						ref: `refs/heads/${branch}`,
						project: { git_http_url: `http://${host.domain}/${repositoryPath}.git` },
					},
				});
				expect(response.ok(), await response.text()).toBe(true);
				expect(await response.json()).toMatchObject({ status: "accepted" });
			}

			await expect(async () => {
				await page.reload({ waitUntil: "domcontentloaded" });
				await expect(page.getByText(updated, { exact: true })).toBeVisible({ timeout: 1000 });
				await expect(newEntry).toBeVisible({ timeout: 1000 });
			}).toPass({ timeout: 20_000 });
		} finally {
			await Promise.all([portal?.stop(), host.close()]);
		}
	});
}
