import { expect } from "@playwright/test";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";

gesCloudTest.describe("GES Cloud article", () => {
	gesCloudTest("keeps the text typed into an article of a local catalog", async ({ member, createCatalog }) => {
		const { catalogPage } = await createCatalog();
		const editor = new ArticleEditorPom(catalogPage);
		const text = `E2E paragraph ${Date.now()}`;

		await expect(editor.proseMirror).toBeVisible();
		await editor.focusAtEnd();
		await editor.press("Enter");
		await editor.type(text);
		await editor.forceSave();
		await member.page.reload();

		await expect(editor.body).toContainText(text);
	});
});
