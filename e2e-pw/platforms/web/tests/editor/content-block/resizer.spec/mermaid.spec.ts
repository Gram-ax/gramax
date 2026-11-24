import { expect } from "@playwright/test";
import { resizerTest } from "./resizer.fixture";

resizerTest.describe("Resizer — Mermaid diagram", () => {
	resizerTest(
		"drag resizer on diagram saves updated scale to markdown",
		async ({ editor, sharedPage, dragResizer, resizer }) => {
			await editor.clickToolbar("semiBlocks");
			await sharedPage.getByRole("menuitemradio", { name: "Mermaid" }).click();

			const diagram = sharedPage.getByTestId("Mermaid");
			await expect(diagram).toBeVisible();
			// The inserted diagram is selected right away.
			await expect(resizer).toHaveAttribute("aria-hidden", "false");
			await diagram.click();

			await expect(resizer).toHaveAttribute("aria-hidden", "false");

			await dragResizer(60);
			await editor.forceSave();

			// The diagram lives in the article, so its width lives in the info string of its fence.
			await editor.assertMarkdownContains(/```mermaid \{scale=\d+px\}/);
		},
	);
});
