import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const IMAGE_BYTES = readFileSync(new URL("./data/img.png", import.meta.url));

const item = (alt: string) => `<image src="./img.png" alt="${alt}" width="300px" height="200px" />`;

// Chromium on Windows (the desktop app's WebView2 included) attaches a dragged <img> to the drop as a file.
const attachDraggedImageAsFile = (page: Page) =>
	page.evaluate(() => {
		Object.defineProperty(DataTransfer.prototype, "files", {
			configurable: true,
			get: () => [new File([new Uint8Array([137, 80, 78, 71])], "img.png", { type: "image/png" })],
		});
	});

editorTest.use({
	files: {
		editor: { "untitled.md": "", "doc-root.yml": "syntax: xml\n", "img.png": Array.from(IMAGE_BYTES) },
	},
	firstEnter: false,
});

editorTest.describe("Gallery drag when the browser attaches the dragged image as a file", () => {
	editorTest("combines two images into a gallery", async ({ editor, sharedPage }) => {
		await editor.setMarkdown([item("A"), "", item("B"), "", "After"].join("\n"));
		await attachDraggedImageAsFile(sharedPage);
		const target = sharedPage.getByRole("img", { name: "B", exact: true });
		const box = await target.boundingBox();

		await sharedPage
			.getByRole("img", { name: "A", exact: true })
			.dragTo(target, { targetPosition: { x: box.width / 2, y: box.height / 2 } });

		await editor.forceSave();
		const written = await editor.markdown();
		expect(written).toMatch(/<gallery>[\s\S]*!\[[AB]\][\s\S]*!\[[AB]\][\s\S]*<\/gallery>/);
		expect(written.match(/!\[/g)).toHaveLength(2);
	});

	editorTest("reorders items inside a gallery", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(["<gallery>", item("A"), "", item("B"), "</gallery>", "", "After"].join("\n"));
		await attachDraggedImageAsFile(sharedPage);
		const target = sharedPage.getByRole("img", { name: "B", exact: true });
		const box = await target.boundingBox();

		await sharedPage
			.getByRole("img", { name: "A", exact: true })
			.dragTo(target, { targetPosition: { x: box.width * 0.9, y: box.height * 0.9 } });

		await editor.forceSave();
		const written = await editor.markdown();
		expect(written).toMatch(/!\[B\][\s\S]*!\[A\]/);
		expect(written.match(/!\[/g)).toHaveLength(2);
	});
});
