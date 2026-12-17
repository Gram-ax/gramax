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

const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });
const closePreviewButton = (page: Page) => printPreview(page).getByRole("button", { name: "Close", exact: true });

catalogTest.afterEach(async ({ sharedPage }) => {
	const close = closePreviewButton(sharedPage);
	if (await close.count()) await close.click();
	await expect(printPreview(sharedPage)).toHaveCount(0, { timeout: PRINT_PREVIEW });
	await closeExport(sharedPage);
	await sharedPage.evaluate(() => localStorage.removeItem("exportPdfProps"));
});

const DOCUMENT_OPTIONS = ["Title page", "Table of contents", "Section numbering"];

const open = async (target: Locator) => {
	await expect(target).toBeVisible();
	await target.click();
};

const closeExport = async (page: Page) => {
	if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);
};

const openPdfExport = async (page: Page, level: "Article" | "Catalog") => {
	await open(page.getByRole("button", { name: "Share", exact: true }));
	const exportPopover = page.getByRole("dialog");
	await open(exportPopover.getByRole("radio", { name: "Export", exact: true }));
	await open(exportPopover.getByRole("tab", { name: level, exact: true }));
	await open(exportPopover.getByRole("radio", { name: "PDF", exact: true }));
};

const exportToPdf = async (page: Page) => {
	await open(page.getByRole("dialog").getByRole("button", { name: "Download PDF" }));
	await expect(closePreviewButton(page)).toBeVisible({ timeout: PRINT_CATALOG });
};

/** By the start of its name: a checkbox is named by its label and description, and "Section numbering" describes itself with "article titles". */
const option = (page: Page, label: string) => page.getByRole("checkbox", { name: new RegExp(`^${label}`) });
const articleTitle = (page: Page) => option(page, "Article title");

catalogTest.describe("PDF export of one article", () => {
	catalogTest(
		"Offers the article title in place of the title page, contents and numbering",
		async ({ sharedPage }) => {
			await openPdfExport(sharedPage, "Article");

			await expect(articleTitle(sharedPage)).toBeChecked();
			for (const option of DOCUMENT_OPTIONS)
				await expect(sharedPage.getByRole("checkbox", { name: option })).toHaveCount(0);

			await closeExport(sharedPage);
			await openPdfExport(sharedPage, "Catalog");

			for (const option of DOCUMENT_OPTIONS)
				await expect(sharedPage.getByRole("checkbox", { name: option })).toBeVisible();
			await expect(articleTitle(sharedPage)).toHaveCount(0);
			await closeExport(sharedPage);
		},
	);

	catalogTest("Leaves the article title off the paper when it is unchecked", async ({ sharedPage }) => {
		await openPdfExport(sharedPage, "Article");
		await articleTitle(sharedPage).uncheck();
		await exportToPdf(sharedPage);

		// biome-ignore lint/plugin: a printed page is a plain div with no role to select by
		const page = sharedPage.locator(".print-body > .page").first();
		await expect(page.getByText("Первый абзац статьи.", { exact: true })).toBeVisible();
		await expect(printPreview(sharedPage).getByRole("heading", { level: 1 })).toHaveCount(0);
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
			await openPdfExport(sharedPage, "Article");
			await exportToPdf(sharedPage);

			// biome-ignore lint/plugin: the title page is a plain div with no role to select by
			await expect(sharedPage.locator(".print-body .title-page")).toHaveCount(0);
			// biome-ignore lint/plugin: the contents page is a plain div with no role to select by
			await expect(sharedPage.locator(".print-body .toc-page")).toHaveCount(0);
			await expect(printPreview(sharedPage).getByRole("heading", { level: 1 })).toHaveText("Одна статья");
		},
	);
});
