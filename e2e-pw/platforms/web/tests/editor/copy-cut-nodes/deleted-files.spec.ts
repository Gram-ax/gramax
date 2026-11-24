import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const PICTURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="red"/></svg>`;

// Pictures load only once they near the viewport: the one below this never did.
const SCREENS_OF_TEXT = Array.from({ length: 80 }, (_, i) => `Paragraph ${i + 1}`).join("\n\n");

editorTest.describe("Deleted files", () => {
	editorTest("undo brings back a picture that never loaded", async ({ editor, sharedPage, basePage }) => {
		await basePage.createFileTree(sharedPage, { editor: { "far.svg": PICTURE_SVG } });
		await editor.setMarkdown(`start(*)\n\n${SCREENS_OF_TEXT}\n\n![](./far.svg)\n`);

		await editor.press("ControlOrMeta+A Backspace");
		await expect.poll(() => basePage.fileExists(sharedPage, "editor/far.svg")).toBe(false);
		await editor.press("ControlOrMeta+z");

		await editor.assertMarkdownContains("![](./far.svg)");
		await expect(() => basePage.assertFileTree(sharedPage, { editor: { "far.svg": PICTURE_SVG } })).toPass();
		await expect(sharedPage.getByRole("img").last()).toBeVisible();
		await expect(sharedPage.getByText(/Не удалось отобразить изображение|Failed to display the image/)).toHaveCount(
			0,
		);
	});
});
