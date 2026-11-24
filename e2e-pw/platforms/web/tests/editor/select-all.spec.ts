import { expect, type Locator } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const HTML_BLOCK = md`
	<html>

	<p>HTML</p>

	</html>
`;

/**
 * Whether the block is really highlighted, not merely inside the editor's selection state: the
 * bug this suite guards reproduces only in a browser, and `state.selection` is right in cases the
 * user still sees nothing selected.
 */
const isHighlighted = (block: Locator) =>
	block.evaluate((element) => {
		const selection = window.getSelection();
		if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false;
		const box = element.getBoundingClientRect();
		return [...selection.getRangeAt(0).getClientRects()].some(
			(rect) =>
				rect.width > 0 &&
				rect.height > 0 &&
				rect.right > box.left &&
				rect.left < box.right &&
				rect.bottom > box.top &&
				rect.top < box.bottom,
		);
	});

editorTest.use({ firstEnter: false });

editorTest.describe("Select all", () => {
	editorTest("selects an article whose whole body is an HTML block", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(HTML_BLOCK);
		await editor.focus();

		await editor.press("ControlOrMeta+A");

		await expect.poll(() => isHighlighted(sharedPage.getByTestId("html-block"))).toBe(true);
	});

	editorTest("selects an article that ends with an image", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("![](./img.png)");
		await editor.focus();

		await editor.press("ControlOrMeta+A");

		await expect.poll(() => isHighlighted(sharedPage.getByTestId("image").first())).toBe(true);
	});

	editorTest("takes the title first and the body on the second press", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(HTML_BLOCK);
		await editor.focus();
		await editor.type("Title");

		await editor.press("ControlOrMeta+A");
		await expect.poll(() => sharedPage.evaluate(() => window.getSelection()?.toString().trim())).toBe("Title");
		await expect.poll(() => isHighlighted(sharedPage.getByTestId("html-block"))).toBe(false);

		await editor.press("ControlOrMeta+A");
		await expect.poll(() => isHighlighted(sharedPage.getByTestId("html-block"))).toBe(true);
	});
});
