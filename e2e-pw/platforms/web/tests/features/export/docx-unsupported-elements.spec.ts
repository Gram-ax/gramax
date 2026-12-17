import { expect, type Page } from "@playwright/test";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";

test.use({
	startUrl: "/docx-unsupported/with-html",
	files: {
		"docx-unsupported": {
			".doc-root.yml": "title: DOCX unsupported\n",
			"with-html.md": '---\ntitle: "With HTML"\n---\n\nText\n\n[html]\n\n<div><p>Raw</p></div>\n\n[/html]\n',
			"plain.md": '---\ntitle: "Plain"\n---\n\nText\n',
		} satisfies FileTree,
	},
});

const openArticleDocxExport = async (page: Page) => {
	await page.getByRole("button", { name: "Share", exact: true }).click();
	const popover = page.getByRole("dialog");
	await popover.getByRole("radio", { name: "Export", exact: true }).click();
	await popover.getByRole("tab", { name: "Article", exact: true }).click();
	await popover.getByRole("radio", { name: "Word (DOCX)", exact: true }).click();
	return popover.getByRole("button", { name: "Download DOCX" });
};

const unsupportedDialog = (page: Page) => page.getByRole("dialog", { name: "Unsupported elements in articles" });

test.describe("DOCX export of an article with unsupported elements", () => {
	test("lists the unsupported elements after the click and downloads on continue", async ({ sharedPage }) => {
		const download = await openArticleDocxExport(sharedPage);
		await expect(unsupportedDialog(sharedPage), "nothing is checked before the click").toBeHidden();

		await download.click();
		const dialog = unsupportedDialog(sharedPage);
		await expect(dialog.getByRole("link", { name: "With HTML" })).toBeVisible();
		await expect(dialog.getByText("html 1")).toBeVisible();

		const docx = sharedPage.waitForEvent("download");
		await dialog.getByRole("button", { name: "Continue" }).click();
		expect((await docx).suggestedFilename(), "the article downloads as DOCX").toMatch(/\.docx$/);
		await expect(dialog).toBeHidden();
	});

	test("downloads nothing on cancel and keeps the export form open", async ({ sharedPage }) => {
		let downloads = 0;
		sharedPage.on("download", () => downloads++);
		const download = await openArticleDocxExport(sharedPage);

		await download.click();
		const dialog = unsupportedDialog(sharedPage);
		await dialog.getByRole("button", { name: "Cancel" }).click();

		await expect(dialog).toBeHidden();
		await expect(download, "the popover stays open").toBeEnabled();
		expect(downloads, "no file is downloaded").toBe(0);
	});
});

test.describe("DOCX export of an article with supported elements only", () => {
	test("downloads at once without asking", async ({ sharedPage }) => {
		await sharedPage.getByRole("button", { name: "Plain", exact: true }).click();
		await expect(sharedPage).toHaveURL(/\/docx-unsupported\/plain$/);
		const download = await openArticleDocxExport(sharedPage);

		const docx = sharedPage.waitForEvent("download");
		await download.click();
		expect((await docx).suggestedFilename(), "the article downloads as DOCX").toMatch(/\.docx$/);
		await expect(unsupportedDialog(sharedPage)).toHaveCount(0);
	});
});
