import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Table controls", () => {
	editorTest("come back on hover after a second line in a cell is erased", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			|(*)|  ||
			|-|-|-|
			||||
			||||
		`);
		const rows = sharedPage.getByRole("table").getByRole("row");
		const cell = rows.nth(1).getByRole("cell").first();
		const otherCell = rows.nth(2).getByRole("cell").nth(1);
		const rowMenu = sharedPage.getByRole("button", { name: "Row actions 2", exact: true, includeHidden: true });

		await cell.click();
		await editor.type("first");
		await editor.press("Enter");
		await editor.type("second");
		await expect(async () => {
			await otherCell.hover();
			await cell.hover();
			await expect(rowMenu).toBeVisible({ timeout: 500 });
		}).toPass({ timeout: 5_000 });

		await editor.press("Backspace ".repeat("second".length + 1).trim());
		await editor.assertMarkdownContains("first");

		await expect(async () => {
			await otherCell.hover();
			await cell.hover();
			await expect(rowMenu).toBeVisible({ timeout: 500 });
		}).toPass({ timeout: 5_000 });
	});
});
