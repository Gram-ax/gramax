import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const IMAGE_BYTES = readFileSync(new URL("./data/img.png", import.meta.url));

editorTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"img.png": Array.from(IMAGE_BYTES),
		},
	},
	initMd: 'before\n\n![](./img.png "A cat"){width=50px height=50px}\n\nafter',
	firstEnter: false,
});

const readClipboard = (page: Page) =>
	page.evaluate(async () => {
		const [item] = await navigator.clipboard.read();
		if (!item?.types.includes("text/html")) return { types: item?.types ?? [], caption: null };
		const html = await (await item.getType("text/html")).text();
		const caption = new DOMParser().parseFromString(html, "text/html").querySelector("figcaption");
		return { types: item.types, caption: caption?.textContent ?? null };
	});

const captionedImageOnClipboard = { types: expect.arrayContaining(["image/png"]), caption: "A cat" };

editorTest.describe("Captioned image on the clipboard", () => {
	editorTest(
		"copy puts the image itself on the clipboard, with the caption beside it",
		async ({ editor, sharedPage }) => {
			await sharedPage.getByTestId("image").first().click();
			await editor.press("ControlOrMeta+C");

			await expect.poll(() => readClipboard(sharedPage)).toEqual(captionedImageOnClipboard);
		},
	);

	editorTest("cut and paste keeps the caption", async ({ editor, sharedPage }) => {
		const images = sharedPage.getByTestId("image");
		await images.first().click();
		await editor.press("ControlOrMeta+X");
		await expect(images).toHaveCount(0);
		await expect.poll(() => readClipboard(sharedPage)).toEqual(captionedImageOnClipboard);

		await editor.press("ControlOrMeta+V");

		await expect(images).toHaveCount(1);
		await expect(sharedPage.getByPlaceholder("Caption", { exact: true })).toHaveValue("A cat");
		await editor.forceSave();
		await expect(editor.markdown()).resolves.toMatch(/!\[\]\(\.\/[^ )]+ "A cat"\)/);
	});
});
