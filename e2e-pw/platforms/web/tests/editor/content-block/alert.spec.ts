import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Alert", () => {
	editorTest("текст предупреждения правится и переживает сохранение", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			[alert:info:Важно]

			текст(*)

			[/alert]
		`);

		const alert = sharedPage.getByTestId("article-editor").locator(".admonition");
		await expect(alert).toBeVisible();
		await expect(alert.getByText("Важно")).toBeVisible();
		await expect(sharedPage.getByRole("alert")).toHaveCount(0);
		await expect(alert.locator(".admonition-heading")).toHaveAttribute("contenteditable", "false");

		await editor.type(" дописан");
		await editor.assertMarkdown(md`
			<alert type="info" title="Важно">

			текст дописан

			</alert>
		`);

		await sharedPage.reload();
		await expect(alert).toBeVisible({ timeout: 60_000 });
		await expect(alert.getByText("Важно")).toBeVisible();
		await expect(alert.getByText("текст дописан")).toBeVisible();
		await expect(sharedPage.getByRole("alert")).toHaveCount(0);
	});
});
