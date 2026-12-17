import { expect } from "@playwright/test";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";

// The workspace's own PDF templates live in its assets folder; one is enough for the template field to be offered.
test.use({
	startUrl: "/share-template/article",
	files: {
		".workspace": { assets: { pdf: { "brand.css": "h1 { color: navy; }\n" } } },
		"share-template": {
			".doc-root.yml": "title: Share template\n",
			"article.md": "---\ntitle: Article\n---\n\nText\n",
		},
	} satisfies FileTree,
});

test.afterEach(async ({ sharedPage }) => {
	if (await sharedPage.getByRole("dialog").count()) await sharedPage.keyboard.press("Escape");
	await expect(sharedPage.getByRole("dialog")).toHaveCount(0);
	await sharedPage.evaluate(() => localStorage.removeItem("exportPdfProps"));
});

test.describe("A custom template in the share popover", () => {
	test("explains the template and links to its documentation", async ({ sharedPage }) => {
		await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
		const popover = sharedPage.getByRole("dialog");
		await popover.getByRole("radio", { name: "Export", exact: true }).click();
		await popover.getByRole("radio", { name: "PDF", exact: true }).click();

		await popover.getByRole("checkbox", { name: "Custom template" }).check();

		await expect(popover.getByText("Use custom CSS styles to format the PDF.")).toBeVisible();
		const more = popover.getByRole("link", { name: "More", exact: true });
		await expect(more).toHaveAttribute(
			"href",
			"https://gram.ax/resources/docs/collaboration/export-docx-pdf/add-custom-template/pdf",
		);
		await expect(more).toHaveAttribute("target", "_blank");
	});
});
