import { expect } from "@playwright/test";
import { resizerTest } from "@web/tests/editor/content-block/resizer.spec/resizer.fixture";

resizerTest.describe("Resizer — Drawio diagram", () => {
	resizerTest(
		"drag resizer on drawio saves updated scale to markdown",
		async ({ editor, sharedPage, resizer, dragResizer }) => {
			await editor.clickToolbar("semiBlocks");
			await sharedPage.getByRole("menuitemradio", { name: "Diagrams.net" }).click();

			await expect(resizer).toHaveAttribute("aria-hidden", "false");
			await expect(sharedPage.getByTestId("drawio").getByRole("img")).toBeVisible();

			await dragResizer(60);
			await editor.forceSave();

			await editor.assertMarkdownContains(/scale="\d+px"/);
		},
	);
});
