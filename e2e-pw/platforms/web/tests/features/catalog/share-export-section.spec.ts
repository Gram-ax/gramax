import { expect, type Page } from "@playwright/test";
import { PRINT_CATALOG, PRINT_PREVIEW } from "@utils/budgets";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";

/** Runnable only because `NO_PRINT` (base.fixture) stops the PDF export just before `window.print()`. */
test.use({
	startUrl: "/share-section/section",
	files: {
		"share-section": {
			".doc-root.yml": "title: Share section\n",
			"outside.md": "---\ntitle: Outside\n---\n\nText outside the section.\n",
			section: {
				"_index.md": "---\ntitle: Section\n---\n\nSection intro.\n",
				"child.md": "---\ntitle: Child\n---\n\nText of the child article.\n",
			},
		} satisfies FileTree,
	},
});

test.setTimeout(120_000);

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

test.describe("Exporting a section from the share popover", () => {
	test("prints the open section with its child articles to PDF", async ({ sharedPage }) => {
		const popover = await openExport(sharedPage);
		await popover.getByRole("tab", { name: "Section", exact: true }).click();
		await popover.getByRole("radio", { name: "PDF", exact: true }).click();
		await expect(popover.getByText(/^The section with its child articles in one file\./)).toBeVisible();

		await popover.getByRole("button", { name: "Download PDF" }).click();

		const preview = printPreview(sharedPage);
		await expect(preview.getByRole("button", { name: "Close", exact: true })).toBeVisible({
			timeout: PRINT_CATALOG,
		});
		await expect(preview.getByText("Text of the child article.")).toBeVisible();
		await expect(preview.getByText("Text outside the section.")).toHaveCount(0);
	});

	test("offers no section for an article without child articles", async ({ catalogPage, sharedPage }) => {
		await catalogPage.navItem("Child").click();
		await expect(sharedPage.getByText("Text of the child article.", { exact: true })).toBeVisible();

		const popover = await openExport(sharedPage);

		await expect(popover.getByRole("tab", { name: "Article", exact: true })).toBeVisible();
		await expect(popover.getByRole("tab", { name: "Section", exact: true })).toHaveCount(0);
	});
});
