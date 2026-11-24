import { expect } from "@playwright/test";
import { resizerTest } from "@web/tests/editor/content-block/resizer.spec/resizer.fixture";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";

const IMAGE_PATH = new URL("../data/img.png", import.meta.url);
const IMAGE_BYTES: number[] = Array.from(readFileSync(fileURLToPath(IMAGE_PATH)));

const IMAGE_MD = '<image src="./img.png" crop="0,0,100,100" scale="50" width="50" height="50" float="center"/>';

const IMAGES_WITHOUT_SCALE = [
	{
		// A pasted picture carries its natural size in px but no scale (createImages.ts).
		name: "pasted image without scale keeps its natural width and stays centered",
		markdown: '<image src="./img.png" width="50px" height="50px"/>',
	},
	{
		// A plain image carries no size at all: it has to render at the file's own 50px, not the column width.
		name: "image without width, height and scale keeps its natural width and stays centered",
		markdown: '<image src="./img.png"/>',
	},
];

resizerTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"img.png": IMAGE_BYTES,
			"doc-root.yml": "syntax: xml\n",
		},
	},
	firstEnter: false,
});

resizerTest.describe("Resizer — Image", () => {
	resizerTest("resizer is hidden when image is not selected", async ({ editor, sharedPage, resizer }) => {
		await editor.setMarkdown(IMAGE_MD);

		const img = sharedPage.getByTestId("image");
		await expect(img).toBeVisible();
		await img.click();

		await editor.press("Escape");
		await sharedPage.getByTestId("article-editor").click({ position: { x: 10, y: 5 } });

		await expect(resizer).toHaveAttribute("aria-hidden", "true");
	});

	resizerTest(
		"drag resizer saves updated scale to markdown and keeps the drag handle",
		async ({ editor, sharedPage, resizer, dragResizer }) => {
			await editor.setMarkdown(IMAGE_MD);

			const img = sharedPage.getByTestId("image");
			await expect(img).toBeVisible();
			await img.click();

			await expect(resizer).toHaveAttribute("aria-hidden", "false");

			// biome-ignore lint/plugin: the node view wrapper that carries the drag handle has no role to select it by
			const dragHandle = img.locator("xpath=ancestor::*[@data-node-view-wrapper]");
			await expect.soft(dragHandle, "drag handle before the resize").toHaveAttribute("data-drag-handle", "true");

			await dragResizer(60);

			// The resize takes the handle off the block while it lasts and has to give it back.
			await expect.soft(dragHandle, "drag handle after the resize").toHaveAttribute("data-drag-handle", "true");

			await editor.forceSave();

			// The picture has nothing but a size on it, so it is written as a Markdown image and the
			// width it was dragged to sits in the same annotation.
			await editor.assertMarkdownContains(/\{[^}]*scale=\d+px[^}]*\}/);
		},
	);

	resizerTest(
		"image stays centered and fills the resizer after enlarging",
		async ({ editor, sharedPage, resizer, dragResizer }) => {
			await editor.setMarkdown(IMAGE_MD);

			const image = sharedPage.getByTestId("image");
			await expect(image).toBeVisible();
			await image.click();
			await expect(resizer).toHaveAttribute("aria-hidden", "false");

			// Drag well past the picture's natural 50px: the frame grows around the center, and the
			// picture has to grow with it instead of staying at its natural width on the frame's left.
			await dragResizer(120);

			// biome-ignore lint/plugin: the resizer's frame is a bare div with no role to select it by
			const frame = await resizer.locator("xpath=..").boundingBox();
			const column = await image.boundingBox();
			const picture = await image.getByRole("img").boundingBox();
			if (!frame || !column || !picture) throw new Error("image is not laid out");

			const center = (box: { x: number; width: number }) => box.x + box.width / 2;
			expect(picture.width).toBeGreaterThan(50);
			expect(Math.abs(picture.width - frame.width)).toBeLessThanOrEqual(1);
			expect(Math.abs(center(picture) - center(column))).toBeLessThanOrEqual(1);
		},
	);

	resizerTest("image without scale keeps its natural width and stays centered", async ({ editor, sharedPage }) => {
		const image = sharedPage.getByTestId("image");
		const picture = image.getByRole("img");

		for (const { name, markdown } of IMAGES_WITHOUT_SCALE)
			await resizerTest.step(name, async () => {
				await editor.setMarkdown(markdown);

				await expect(picture).toBeVisible();
				// biome-ignore lint/plugin: the loading skeleton is a bare class, with no role or busy state to wait on
				await expect(image.locator(".skeleton")).toHaveCount(0);

				const column = await image.boundingBox();
				const box = await picture.boundingBox();
				if (!column || !box) throw new Error("image is not laid out");

				const center = (b: { x: number; width: number }) => b.x + b.width / 2;
				expect.soft(column.width).toBeGreaterThan(200);
				expect.soft(Math.abs(box.width - 50)).toBeLessThanOrEqual(1);
				expect.soft(Math.abs(center(box) - center(column))).toBeLessThanOrEqual(1);
			});
	});

	resizerTest(
		"drag resizer far right stops at the full article width and saves that width",
		async ({ editor, sharedPage, resizer, dragResizer }) => {
			await editor.setMarkdown(IMAGE_MD);

			const img = sharedPage.getByTestId("image");
			await expect(img).toBeVisible();
			await img.click();

			await expect(resizer).toHaveAttribute("aria-hidden", "false");

			// The full width is the content box of the wrapper inside the article's scroll container: what
			// ArticleLayout measures and hands to every resizer as the widest a block may grow.
			const fullWidth = await sharedPage.getByTestId("article-scroll-container").evaluate((container) => {
				const wrapper = container.firstElementChild as HTMLElement;
				const { paddingLeft, paddingRight } = getComputedStyle(wrapper);
				return wrapper.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
			});

			await dragResizer(2000);
			await editor.forceSave();

			const scale = (await editor.markdown()).match(/\{[^}]*scale=(\d+)px[^}]*\}/)?.[1];
			expect(scale, "the dragged width is saved in px").toBeDefined();
			expect(Math.abs(Number(scale) - fullWidth)).toBeLessThanOrEqual(1);
		},
	);
});
