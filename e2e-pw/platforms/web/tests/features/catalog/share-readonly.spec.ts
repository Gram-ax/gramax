import { expect, type Page } from "@playwright/test";
import { PRINT_CATALOG, PRINT_PREVIEW } from "@utils/budgets";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";

test.use({
	isReadOnly: true,
	startUrl: "/share-readonly/article",
	files: {
		"share-readonly": {
			".doc-root.yml": "title: Share read-only\n",
			"article.md": "---\ntitle: Article\n---\n\nText\n",
		} satisfies FileTree,
	},
});

const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });

const openExport = async (page: Page) => {
	await page.getByRole("button", { name: "Share", exact: true }).click();
	const popover = page.getByRole("dialog");
	await popover.getByRole("radio", { name: "Export", exact: true }).click();
	return popover;
};

test.afterEach(async ({ sharedPage }) => {
	const close = printPreview(sharedPage).getByRole("button", { name: "Close", exact: true });
	if (await close.count()) await close.click();
	await expect(printPreview(sharedPage)).toHaveCount(0, { timeout: PRINT_PREVIEW });
	if (await sharedPage.getByRole("dialog").count()) await sharedPage.keyboard.press("Escape");
	await expect(sharedPage.getByRole("dialog")).toHaveCount(0);
	await sharedPage.evaluate(() => localStorage.removeItem("exportPdfProps"));
});

test.describe("Sharing a catalog in the read-only mode", () => {
	test("offers only the link, without publishing", async ({ sharedPage }) => {
		await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
		const popover = sharedPage.getByRole("dialog");

		await expect(popover.getByRole("button", { name: "Copy link" })).toBeVisible();
		await expect(popover.getByRole("button", { name: "Publish to Git storage" })).toHaveCount(0);
	});

	// The archive follows the right to edit the catalog, as the catalog menu's did, not the read-only mode.
	test("offers PDF, DOCX and the archive to a user who may edit the catalog", async ({ sharedPage }) => {
		const popover = await openExport(sharedPage);
		await popover.getByRole("tab", { name: "Catalog", exact: true }).click();

		await expect(popover.getByRole("radio", { name: "PDF", exact: true })).toBeVisible();
		await expect(popover.getByRole("radio", { name: "Word (DOCX)", exact: true })).toBeVisible();
		await expect(popover.getByRole("radio", { name: "ZIP archive", exact: true })).toBeVisible();
	});

	test("prints the catalog to PDF", async ({ sharedPage }) => {
		test.setTimeout(PRINT_CATALOG + PRINT_PREVIEW);
		const popover = await openExport(sharedPage);
		await popover.getByRole("tab", { name: "Catalog", exact: true }).click();
		await popover.getByRole("radio", { name: "PDF", exact: true }).click();

		await popover.getByRole("button", { name: "Download PDF" }).click();

		const preview = printPreview(sharedPage);
		await expect(preview.getByRole("button", { name: "Close", exact: true })).toBeVisible({
			timeout: PRINT_CATALOG,
		});
		await expect(preview.getByText("Text", { exact: true })).toBeVisible();
	});

	test("downloads the article as DOCX", async ({ sharedPage }) => {
		const popover = await openExport(sharedPage);
		await popover.getByRole("tab", { name: "Article", exact: true }).click();
		await popover.getByRole("radio", { name: "Word (DOCX)", exact: true }).click();

		const download = sharedPage.waitForEvent("download");
		await popover.getByRole("button", { name: "Download DOCX" }).click();

		expect((await download).suggestedFilename()).toMatch(/\.docx$/);
	});
});
