import { type Browser, expect, type Page } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import EnterpriseCreds from "@web/enterprise/pom/enterprise.pom";
import { SsoPom } from "@web/enterprise/pom/sso.pom";
import { execFileSync } from "child_process";
import { join } from "path";

const WEB_URL = `http://localhost:${Number(process.env.GX_E2E_WEB_PORT) || 6001}`;

export const GES_ROUND_TRIP = 30_000;

/**
 * GES gives a reader the catalogs it lists for them by name, and a local catalog it does not know is closed to them.
 * The stand lets READER read `reader` (`scripts/enterprise/test-local/data/repositories/gramax-test/reader.yaml`),
 * so a quiz a reader answers lives in a catalog of that name.
 */
export const READER_CATALOG = "reader";

export const article = (title: string, ...questions: string[]) =>
	`---\ntitle: ${title}\n---\n\n${questions.join("\n\n")}\n`;

/** The answers go to GES under an id made of the repository's head commit, so the catalog must be a git repository. */
export const commitCatalog = (root: string, catalog: string) => {
	const cwd = join(root, catalog);
	const git = (...args: string[]) =>
		execFileSync(
			"git",
			["-c", "user.name=e2e", "-c", "user.email=e2e@test.local", "-c", "commit.gpgsign=false", ...args],
			{ cwd },
		);
	git("init");
	git("add", "-A");
	git("commit", "-m", "e2e: quiz articles");
};

/** Opens the answers to the quiz article `title` in the workspace owner's admin panel of the web app. */
export const inQuizReport = async (browser: Browser, title: string, check: (page: Page) => Promise<void>) => {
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
		// Training is a built-in module, and the modules sit in a group of the sidebar that starts folded.
		// A sidebar sub-item is an anchor (`href="#"`), so it is a link, not a button.
		const training = admin.getByRole("link", { name: "Training" });
		if (!(await training.isVisible())) await admin.getByRole("button", { name: "Modules" }).click();
		await training.click();
		await page.getByRole("row", { name: new RegExp(title) }).click({ timeout: GES_ROUND_TRIP });

		await expect(page.getByRole("heading", { name: title })).toBeVisible();
		await check(page);
	} finally {
		await context.close();
	}
};
