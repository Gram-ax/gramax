import { type Browser, expect, type Locator, type Page } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import EnterpriseCreds from "@web/enterprise/pom/enterprise.pom";
import { SsoPom } from "@web/enterprise/pom/sso.pom";
import { execFileSync } from "child_process";
import { writeFileSync } from "fs";
import { join } from "path";

const WEB_URL = `http://localhost:${Number(process.env.GX_E2E_WEB_PORT) || 6001}`;

export const GES_ROUND_TRIP = 30_000;

/**
 * GES gives a reader the catalogs it lists for them by name, and a local catalog it does not know is closed to them.
 * The stand lets READER read `reader` (`scripts/enterprise/test-local/data/repositories/gramax-test/reader.yaml`),
 * so a quiz a reader answers lives in a catalog of that name.
 */
export const READER_CATALOG = "reader";
const READER_NAME = "Reader";

export const article = (title: string, ...questions: string[]) =>
	`---\ntitle: ${title}\n---\n\n${questions.join("\n\n")}\n`;

const catalogGit =
	(root: string, catalog: string) =>
	(...args: string[]) =>
		execFileSync(
			"git",
			["-c", "user.name=e2e", "-c", "user.email=e2e@test.local", "-c", "commit.gpgsign=false", ...args],
			{ cwd: join(root, catalog) },
		);

/** The answers go to GES under an id made of the repository's head commit, so the catalog must be a git repository. */
export const commitCatalog = (root: string, catalog: string) => {
	const git = catalogGit(root, catalog);
	git("init");
	git("add", "-A");
	git("commit", "-m", "e2e: quiz articles");
};

/** A new head commit that touches no quiz article, as a colleague's edit of another article would. */
export const commitOtherArticle = (root: string, catalog: string, file: string, content: string) => {
	const git = catalogGit(root, catalog);
	writeFileSync(join(root, catalog, file), content);
	git("add", "-A");
	git("commit", "-m", `e2e: ${file}`);
};

/** Opens the Training module in the workspace owner's admin panel of the web app. */
export const inTraining = async (browser: Browser, check: (page: Page) => Promise<void>) => {
	const context = await browser.newContext({ baseURL: WEB_URL, locale: "en-US", ignoreHTTPSErrors: true });
	try {
		await context.addInitScript(() => {
			window.localStorage.setItem("NO_DESKTOP", "1");
			window.localStorage.setItem("NO_PRINT", "1");
		});
		const page = await context.newPage();
		await gotoWhenReady(page, "/");
		await new SsoPom(page).signIn(new EnterpriseCreds().workspaceOwner);

		const switcher = page.getByTestId("switch-workspace");
		const workspace = (await switcher.innerText()).trim();
		const admin = page.getByRole("dialog");
		await expect(async () => {
			if (await admin.isVisible()) return;
			if (!(await page.getByRole("menu").isVisible())) await switcher.click();
			await page.getByRole("menuitem", { name: workspace }).getByRole("button").click();
			await expect(admin).toBeVisible({ timeout: 5000 });
		}).toPass({ timeout: GES_ROUND_TRIP });
		await admin.getByRole("button", { name: "Training", exact: true }).click({ timeout: GES_ROUND_TRIP });
		await check(page);
	} finally {
		await context.close();
	}
};

/** Opens the reader's answers to the quiz article `title`: the form's dashboard, then the attempt in its table. */
export const inQuizReport = (browser: Browser, title: string, check: (attempt: Locator) => Promise<void>) =>
	inTraining(browser, async (page) => {
		await page.getByRole("row", { name: new RegExp(title) }).click({ timeout: GES_ROUND_TRIP });
		await page
			.getByRole("row")
			.filter({ has: page.getByText(READER_NAME, { exact: true }) })
			.first()
			.click({ timeout: GES_ROUND_TRIP });

		await expect(page.getByRole("heading", { name: title })).toBeVisible();
		await check(page.getByRole("dialog", { name: READER_NAME, exact: true }));
	});

/** The portal reads a catalog once; this makes it take the head commit a colleague's edit left on disk. */
export const refreshCatalog = async (server: { url: string; secret: string }, catalog: string) => {
	const res = await fetch(`${server.url}/api/webhook/refresh/${catalog}`, {
		method: "POST",
		headers: { "X-Webhook-Token": server.secret },
	});
	expect(res.ok, `the portal refreshes ${catalog}: ${res.status}`).toBe(true);
};
