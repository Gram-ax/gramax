import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";

const IMAGE_BYTES: number[] = Array.from(
	readFileSync(fileURLToPath(new URL("../content-block/data/img.png", import.meta.url))),
);

const IMAGE_MD = "![Picture](./img.png){width=50px height=50px}";

editorTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"img.png": IMAGE_BYTES,
			"doc-root.yml": "syntax: xml\n",
		},
	},
	firstEnter: false,
});

editorTest.describe("Image inside a list item", () => {
	editorTest("pressing down moves the item with the image down, twice in a row", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			-  first

			-  ${IMAGE_MD}

			-  second

			-  third
		`);

		const image = sharedPage.getByRole("img", { name: "Picture", exact: true });
		await expect(image).toBeVisible();
		await image.click();

		await editor.press("ControlOrMeta+ArrowDown");
		await editor.assertMarkdown(md`
			- first
			- second
			- ${IMAGE_MD}
			- third
		`);

		// A second press checks the selection survived the move: without it the next command has nothing to move.
		await editor.press("ControlOrMeta+ArrowDown");
		await editor.assertMarkdown(md`
			- first
			- second
			- third
			- ${IMAGE_MD}
		`);
	});

	editorTest("pressing up moves the item with the image up", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			-  first

			-  second

			-  ${IMAGE_MD}
		`);

		const image = sharedPage.getByRole("img", { name: "Picture", exact: true });
		await expect(image).toBeVisible();
		await image.click();

		await editor.press("ControlOrMeta+ArrowUp");
		await editor.assertMarkdown(md`
			- first
			- ${IMAGE_MD}
			- second
		`);
	});

	editorTest("pressing enter on the image opens a new list item below it", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			-  first

			-  ${IMAGE_MD}
		`);

		const image = sharedPage.getByRole("img", { name: "Picture", exact: true });
		await expect(image).toBeVisible();
		await image.click();

		await editor.press("Enter");
		await editor.type("after");
		await editor.assertMarkdown(md`
			- first
			- ${IMAGE_MD}
			- after
		`);
	});
});
