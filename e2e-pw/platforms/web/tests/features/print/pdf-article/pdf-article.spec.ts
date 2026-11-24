import { PRINT_CATALOG, PRINT_PREVIEW } from "@utils/budgets";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";
import { expect, type Locator, type Page } from "playwright/test";

/**
 * What the PDF dialog offers for one article, and what that article comes out as.
 *
 * One article is not a document of articles: a title page repeats its title, a table of contents lists that one
 * title, and the numbering numbers articles. The dialog offered all three anyway, and nothing to leave out the
 * article's own title, which is what an author printing a single page asks for.
 *
 * Runnable only because `NO_PRINT` (base.fixture) stops the export just before `window.print()`.
 */
catalogTest.use({
	startUrl: "/print-article/1-article",
	files: {
		"print-article": {
			".doc-root.yml": "title: Print Article\nsyntax: xml\nsupportedLanguages: []\n",
			"_index.md": '---\ntitle: "Print Article"\n---\n\nКорень каталога.\n',
			"1-article.md": '---\ntitle: "Одна статья"\n---\n\nПервый абзац статьи.\n',
		} satisfies FileTree,
	},
});

catalogTest.setTimeout(120_000);

catalogTest.afterEach(async ({ sharedPage }) => {
	const close = sharedPage.locator(".print-debug-close");
	if (await close.count()) await close.click();
	await expect(sharedPage.locator(".print-body")).toHaveCount(0, { timeout: PRINT_PREVIEW });
	await sharedPage.evaluate(() => localStorage.removeItem("exportPdfProps"));
});

const DOCUMENT_OPTIONS = ["Title page", "Table of contents", "Section numbering"];

const open = async (target: Locator) => {
	await expect(target).toBeVisible();
	await target.click();
};

const openArticleExport = async (page: Page) => {
	await page.locator('[data-sidebar="menu-item"]', { hasText: "Одна статья" }).hover();
	await open(page.getByTestId("article-actions"));
	await open(page.getByRole("menuitem", { name: /Export/i }));
	await open(page.getByRole("menuitem", { name: /Article to PDF/i }));
	await expect(page.getByRole("dialog", { name: /Export article to PDF/i })).toBeVisible();
};

const openCatalogExport = async (page: Page) => {
	await open(page.getByTestId("catalog-actions"));
	await open(page.getByRole("menuitem", { name: /Export/i }));
	await open(page.getByRole("menuitem", { name: /Catalog to PDF/i }));
	await expect(page.getByRole("dialog", { name: /Export catalog to PDF/i })).toBeVisible();
};

const exportToPdf = async (page: Page) => {
	await open(page.getByRole("button", { name: /Open print dialog/i }));
	await expect(page.locator(".print-debug-close")).toBeVisible({ timeout: PRINT_CATALOG });
};

/** By the start of its name: a checkbox is named by its label and description, and "Section numbering" describes itself with "article titles". */
const option = (page: Page, label: string) => page.getByRole("checkbox", { name: new RegExp(`^${label}`) });
const articleTitle = (page: Page) => option(page, "Article title");

catalogTest.describe("PDF export of one article", () => {
	catalogTest(
		"Offers the article title in place of the title page, contents and numbering",
		async ({ sharedPage }) => {
			await openArticleExport(sharedPage);

			await expect(articleTitle(sharedPage)).toBeChecked();
			for (const option of DOCUMENT_OPTIONS)
				await expect(sharedPage.getByRole("checkbox", { name: option })).toHaveCount(0);

			await open(sharedPage.getByRole("button", { name: "Close", exact: true }));
			await openCatalogExport(sharedPage);

			for (const option of DOCUMENT_OPTIONS)
				await expect(sharedPage.getByRole("checkbox", { name: option })).toBeVisible();
			await expect(articleTitle(sharedPage)).toHaveCount(0);
			await open(sharedPage.getByRole("button", { name: "Close", exact: true }));
		},
	);

	catalogTest("Leaves the article title off the paper when it is unchecked", async ({ sharedPage }) => {
		await openArticleExport(sharedPage);
		await articleTitle(sharedPage).uncheck();
		await exportToPdf(sharedPage);

		const page = sharedPage.locator(".print-body > .page").first();
		await expect(page.locator("p", { hasText: "Первый абзац статьи." })).toBeVisible();
		await expect(sharedPage.locator(".print-body h1")).toHaveCount(0);
	});

	catalogTest("Prints the article title when it is checked", async ({ sharedPage }) => {
		await openArticleExport(sharedPage);
		await exportToPdf(sharedPage);

		await expect(sharedPage.locator(".print-body > .page").first().locator("h1")).toHaveText("Одна статья");
	});

	catalogTest(
		"Prints one article without a title page, contents or numbering, whatever the catalog export was set to",
		async ({ sharedPage }) => {
			await sharedPage.evaluate(() =>
				localStorage.setItem(
					"exportPdfProps",
					JSON.stringify({ titlePage: true, tocPage: true, titleNumber: true, articleTitle: true }),
				),
			);
			await openArticleExport(sharedPage);
			await exportToPdf(sharedPage);

			await expect(sharedPage.locator(".print-body .title-page")).toHaveCount(0);
			await expect(sharedPage.locator(".print-body .toc-page")).toHaveCount(0);
			await expect(sharedPage.locator(".print-body h1")).toHaveText("Одна статья");
		},
	);
});
