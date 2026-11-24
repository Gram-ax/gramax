import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { hookCatalogPage } from "@web/utils/hookPages";
import { catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;

const article = (title: string) => `---\ntitle: ${title}\n---\n\n${title} text.\n`;
const notFound = (catalogPage: CatalogPage) => catalogPage.raw.getByRole("heading", { name: /Article not found/i });

const discardRow = async (catalogPage: CatalogPage, title: string) => {
	const git = catalogPage.git();
	const row = git.publishTab.getByText(title, { exact: true });
	await expect(row).toBeVisible({ timeout: GIT_CALL });
	await row.hover();
	// The row is the nearest ancestor that owns its own discard button.
	// biome-ignore lint/plugin: the publish tree row has no role to select by yet, only its discard button does
	const rowBox = row.locator("xpath=ancestor::*[.//button[@aria-label='Discard changes']][1]");
	await rowBox.getByRole("button", { name: "Discard changes", exact: true }).click();
	await catalogPage.raw
		.getByRole("alertdialog")
		.getByRole("button", { name: /Discard/ })
		.click();
	// The discard has landed only once the panel drops the row. What the tests check next can be on screen
	// before that (a restored article is shown from its old version anyway), and a test that ends earlier
	// leaves the discard running into the next test's reload, which aborts it half-way through the repository.
	await expect(row).toHaveCount(0, { timeout: GIT_CALL });
};

test.describe("publish panel keeps the reader on an existing article", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: catalogFiles(catalogName, { "alpha.md": article("Alpha"), "beta.md": article("Beta") }),
		});
		await catalogPage.git().closePublish();
	});

	test("closing the panel on a deleted article returns to the last one shown", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, "alpha"));
		await catalogPage.waitForLoad();
		await catalogPage.deleteNavItem("Beta");
		await catalogPage.goto(remoteCatalogUrl(catalogName, "alpha"));
		await catalogPage.waitForLoad();

		const git = catalogPage.git();
		await git.openPublish();
		const row = git.publishTab.getByText("Beta", { exact: true });
		await expect(row).toBeVisible({ timeout: GIT_CALL });
		await row.click();
		await expect(catalogPage.raw).toHaveURL(/\/beta(\?|$)/, { timeout: GIT_CALL });

		await git.closePublish();
		await expect(catalogPage.raw).toHaveURL(/\/alpha(\?|$)/, { timeout: GIT_CALL });
		await expect(notFound(catalogPage)).toHaveCount(0);
	});

	test("restoring the deleted article on screen keeps it open", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, "alpha"));
		await catalogPage.waitForLoad();
		const git = catalogPage.git();
		await git.openPublish();
		await git.publishTab.getByText("Beta", { exact: true }).click();
		await expect(catalogPage.raw).toHaveURL(/\/beta(\?|$)/, { timeout: GIT_CALL });

		await discardRow(catalogPage, "Beta");
		await expect(catalogPage.raw).toHaveURL(/\/beta(\?|$)/, { timeout: GIT_CALL });
		await expect(catalogPage.raw.getByText("Beta text.")).toBeVisible({ timeout: GIT_CALL });
		await git.closePublish();
		await expect(catalogPage.raw).toHaveURL(/\/beta(\?|$)/);
	});

	test("discarding a new root article goes to the article above it, not the first one", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, "beta"));
		await catalogPage.waitForLoad();
		await catalogPage.createRootArticle();
		await catalogPage.goto(remoteCatalogUrl(catalogName, "untitled"));
		await catalogPage.waitForLoad();

		const git = catalogPage.git();
		await git.openPublish();
		await discardRow(catalogPage, "Untitled");
		// Seeded orders: Alpha, Beta, Test, then the new article — its neighbour is Test, the first is Alpha.
		await expect(catalogPage.raw).toHaveURL(/\/test(\?|$)/, { timeout: GIT_CALL });
	});
});
