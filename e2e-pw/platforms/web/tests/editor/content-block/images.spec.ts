import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";
import { transferFiles } from "@web/utils/videoFiles";

const IMAGE_FIXTURE = new URL("./data/img.png", import.meta.url);
const PASTED_IMAGE = "![](./untitled.webp){width=50px height=50px}";
const NAMED_IMAGE = "![Picture](./untitled.webp){width=50px height=50px}";

editorTest.describe("Images", () => {
	editorTest("copies an inserted image from the article", async ({ editor, basePage, sharedPage }) => {
		await basePage.copyFileToClipboard(IMAGE_FIXTURE);
		await editor.press("ControlOrMeta+V");

		const images = sharedPage.getByTestId("image");
		await expect(images).toHaveCount(1);

		await sharedPage.evaluate(() => navigator.clipboard.writeText("not an image"));
		await images.first().click();
		await editor.press("ControlOrMeta+C ArrowRight Enter Enter ControlOrMeta+V");

		await expect(images).toHaveCount(2);
		await editor.forceSave();
		await expect(editor.markdown()).resolves.toMatch(
			/^!\[\]\(\.\/untitled\.webp\)\{width=50px height=50px\}\s+!\[\]\(\.\/untitled-\d+\.webp\)\{width=50px height=50px\}\s*$/,
		);
	});

	editorTest("paste image from clipboard & navigate", async ({ editor, basePage, sharedPage }) => {
		await editor.type("before");
		await editor.press("Enter");

		await basePage.copyFileToClipboard(IMAGE_FIXTURE);
		await editor.press("ControlOrMeta+V");
		await expect(sharedPage.locator(".image-container img")).toBeVisible();

		await editor.press("Enter");
		await editor.type("after");

		await editor.press("ArrowUp ArrowUp");
		await editor.type("1");
		await editor.press("ArrowDown ArrowDown");
		await editor.type("2");

		await expect(sharedPage.getByRole("alert")).toHaveCount(0);
		await expect(sharedPage.locator(".image-container img")).toBeVisible();

		await editor.assertMarkdown(
			`
before1

![](./untitled.webp){width=50px height=50px}

2after
		`,
			{ ignoreTabs: true },
		);
	});

	// The cursor marker is deleted after the article loads, so the image's position moves while its node stays the
	// same: the node view has to follow the selection to a position it was not created at.
	for (const { from, markdown } of [
		{ from: "the paragraph above", markdown: `Before image(*)\n\n${NAMED_IMAGE}` },
		{ from: "a list item above", markdown: `- Item(*)\n\n${NAMED_IMAGE}` },
	])
		editorTest(
			`the arrow down from ${from} selects an image in a frame`,
			async ({ editor, basePage, sharedPage }) => {
				await basePage.copyFileToClipboard(IMAGE_FIXTURE);
				await editor.press("ControlOrMeta+V");
				await editor.assertMarkdownContains(PASTED_IMAGE);

				await editor.setMarkdown(markdown);
				const image = sharedPage.getByRole("img", { name: "Picture", exact: true });
				await expect(image).toBeVisible();
				await editor.assertBlockNotSelected(image);

				await editor.press("ArrowDown");

				await editor.assertBlockSelected(image);
			},
		);

	editorTest("a picture copied with its caption is pasted with that caption", async ({ editor }) => {
		await editor.setMarkdown("Before(*)");

		await transferFiles(
			editor.proseMirror,
			"paste",
			[{ name: "image.png", type: "image/png", bytes: readFileSync(IMAGE_FIXTURE) }],
			{
				"text/plain": "A cat",
				"text/html": '<figure><img src="data:image/png;base64,AA=="><figcaption>A cat</figcaption></figure>',
			},
		);

		await editor.assertMarkdownContains('![](./untitled.webp "A cat")');
	});
});
