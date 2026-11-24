import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Fragments", () => {
	editorTest(
		"a fragment is created, filled, inserted into an article and deleted",
		async ({ catalogPage, sharedPage, editor }) => {
			await editorTest.step("create & fill fragment", async () => {
				await editor.clickToolbar("semiBlocks");
				await sharedPage.getByTestId("fragments-menu").hover();
				await sharedPage.getByTestId("manage-fragments").click();
				const fragmentsPanel = sharedPage.getByRole("dialog", { name: "Fragments" });
				await expect(fragmentsPanel).toBeVisible();
				await fragmentsPanel.getByTestId("create-fragment").click();

				// No focus() here: the fragment's editor is still loading behind a spinner, and the only
				// ProseMirror to focus at that moment is the article's. The article's editor can also take the
				// focus back on its own: the closed menu returns it there once its exit animation has played,
				// and under load that comes after the create click. So typing waits for the fragment view to
				// replace the article, when the only editor left to hold the focus is the fragment's.
				await expect(editor.body).toBeHidden();
				await editor.type("Test Fragment");
				await editor.press("Enter");
				await editor.type("fragment content");
				await editor.press("Enter");
				await editor.clickToolbar("headers");
				await sharedPage.getByRole("menuitemradio", { name: /Heading 2/ }).click();
				await editor.type("Fragment Heading");

				// The fragment's editor puts its own flush on top of the article's (useForceSaveHandle), so
				// forceSave writes the fragment, and the unsaved dot going out says the write has landed.
				await editor.forceSave();
				await expect(sharedPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved");
				// The title shows in the panel's list and in the fragment's editor.
				await expect(sharedPage.getByText("Test Fragment")).toHaveCount(2);
			});

			await editorTest.step("insert fragment into article", async () => {
				// The fragment's view stands in for the article's on the same address; a reload brings the article back.
				await editor.reload();
				await editor.focus();
				await editor.press("Enter");

				await editor.clickToolbar("semiBlocks");
				await sharedPage.getByTestId("fragments-menu").hover();
				await expect(sharedPage.getByRole("menuitem", { name: "Test Fragment" })).toBeVisible();
				await sharedPage.getByRole("menuitem", { name: "Test Fragment" }).click();
				await editor.assertMarkdownContains(/<fragment id=".+" \/>/);

				// The article shows what was typed into the fragment, not only a tag pointing at it.
				await expect.soft(editor.body.getByText("fragment content")).toBeVisible();
				await expect.soft(editor.body.getByRole("heading", { name: "Fragment Heading" })).toBeVisible();
			});

			await editorTest.step("delete fragment", async () => {
				// The article is emptied first, so the fragment goes as one that no article uses.
				await editor.setMarkdown("");
				await editor.clickToolbar("semiBlocks");
				await sharedPage.getByTestId("fragments-menu").hover();
				await sharedPage.getByTestId("manage-fragments").click();
				const fragmentRow = sharedPage.getByTestId("fragment-row").filter({ hasText: "Test Fragment" });
				await fragmentRow.hover();
				await fragmentRow.getByRole("button", { name: "Actions" }).click();
				await sharedPage.getByText("Delete").click();
				await sharedPage.getByRole("button", { name: "Continue" }).click();
				// The row goes once the file is removed and the list is read again.
				await expect(fragmentRow).toHaveCount(0);
			});

			await editorTest.step("verify fragment deleted", async () => {
				await sharedPage.reload();
				await catalogPage.waitForLoad();
				await editor.clickToolbar("semiBlocks");
				await sharedPage.getByTestId("fragments-menu").hover();
				await sharedPage.getByTestId("manage-fragments").click();
				await expect(sharedPage.getByTestId("fragments-empty-state")).toBeVisible();
			});
		},
	);
});
