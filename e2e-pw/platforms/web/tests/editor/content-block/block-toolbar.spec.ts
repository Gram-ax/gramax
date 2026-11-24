import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { TOOLTIP_REVEAL } from "@utils/budgets";
import { editorTest } from "@web/fixtures/editor.fixture";

const image = '<image src="./img.png" alt="Toolbar picture" width="200px" height="200px" />';
const content = `Before image\n\n${image}\n\nAfter image`;
const toolbar = (page: Page) => page.locator('[role="article-inline-toolbar"]');
const picture = (page: Page) => page.getByRole("img", { name: "Toolbar picture", exact: true });

editorTest("video link button opens its input and saves a new URL", async ({ editor, sharedPage }) => {
	await editor.setMarkdown('<video path="" />\n\n(*)After video');
	await editor.press("ArrowUp");
	const bar = toolbar(sharedPage);
	await bar.getByRole("button", { name: "Video link", exact: true }).click();
	const input = sharedPage.getByRole("textbox", { name: "Video link", exact: true });
	await expect(input).toBeVisible();
	await expect(input).toBeFocused();
	// An address that never loads: only the saved value matters here.
	await input.fill("https://media.invalid/video.mp4");
	await input.press("Enter");
	await editor.assertMarkdownContains('path="https://media.invalid/video.mp4"');
});

editorTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"toolbar.txt": "File toolbar content",
			"doc-root.yml": "syntax: xml\n",
			"img.png": Array.from(readFileSync(new URL("./data/img.png", import.meta.url))),
		},
	},
});

editorTest("file uses the shared animated toolbar and preserves its text on unlink", async ({ editor, sharedPage }) => {
	await editor.setMarkdown("[Toolbar file](./toolbar.txt)\n\nAfter file");
	await sharedPage.getByText("Toolbar file", { exact: true }).click();
	const bar = toolbar(sharedPage);
	await expect(bar.getByRole("button", { name: "toolbar.txt", exact: true })).toBeVisible();
	await expect(bar.getByRole("button", { name: "Download", exact: true })).toBeVisible();
	await expect(bar).toHaveCount(1);
	const file = await sharedPage.getByText("Toolbar file", { exact: true }).boundingBox();
	await expect.poll(async () => (await bar.boundingBox())?.y).toBeGreaterThanOrEqual(file.y + file.height);
	const animation = await bar.evaluate((element) => {
		const box = element.closest("[data-animation]");
		const button = element.querySelector("button");
		return { name: box?.getAttribute("data-animation"), buttonAnimation: getComputedStyle(button).animationName };
	});
	expect(animation.name).toBe("article-popover");
	expect(animation.buttonAnimation).toBe("article-popover-stagger-animation");
	const [frames] = await Promise.all([
		bar.evaluate(async (element) => {
			const labels: boolean[] = [];
			while (element.isConnected) {
				labels.push(!!element.querySelector('button[aria-label="toolbar.txt"]'));
				await new Promise(requestAnimationFrame);
			}
			return labels;
		}),
		sharedPage.getByText("After file", { exact: true }).click(),
	]);
	expect(frames.length).toBeGreaterThan(1);
	expect(frames.every(Boolean)).toBe(true);
	await sharedPage.getByText("Toolbar file", { exact: true }).click();
	await bar.getByRole("button", { name: "Delete file", exact: true }).click();
	await editor.assertMarkdownContains("Toolbar file\n\nAfter file");
	await expect(bar).toBeHidden();
});

editorTest("image selection shows its actions above the image", async ({ editor, sharedPage }) => {
	await editor.setMarkdown(content);
	await picture(sharedPage).click();
	const bar = toolbar(sharedPage);
	for (const name of ["Edit", "Caption", "Align", "Leave a comment", "Delete"]) {
		await expect(bar.getByRole("button", { name, exact: true })).toBeVisible();
	}
	const box = await bar.boundingBox();
	const img = await picture(sharedPage).boundingBox();
	if (!box || !img) return;

	expect(box.y + box.height).toBeLessThanOrEqual(img.y);
});

editorTest("hover does not show actions and Escape and clicking text dismiss them", async ({ editor, sharedPage }) => {
	await editor.setMarkdown(content);
	await picture(sharedPage).hover();
	await expect(toolbar(sharedPage)).toBeHidden();
	await picture(sharedPage).click();
	await expect(toolbar(sharedPage)).toBeVisible();
	await editor.press("Escape");
	await expect(toolbar(sharedPage)).toBeHidden();
	await sharedPage.getByText("After image", { exact: true }).click();
	await picture(sharedPage).click();
	await expect(toolbar(sharedPage)).toBeVisible();
	await sharedPage.getByText("After image", { exact: true }).click();
	await expect(toolbar(sharedPage)).toBeHidden();
});

editorTest("adjacent images share one toolbar", async ({ editor, sharedPage }) => {
	await editor.setMarkdown(`${image}\n\n${image}\n\nAfter`);
	await picture(sharedPage).first().click();
	await expect(toolbar(sharedPage)).toHaveCount(1);
	await expect(toolbar(sharedPage)).toBeVisible();
});

editorTest("arrow navigation selects an image and shows its toolbar", async ({ editor, sharedPage }) => {
	await editor.setMarkdown(`${image}\n\n(*)After image`);
	await editor.press("ArrowUp");
	await expect(toolbar(sharedPage).getByRole("button", { name: "Delete", exact: true })).toBeVisible();
});

editorTest("note cursor shows note actions and selected text shows formatting", async ({ editor, sharedPage }) => {
	await editor.setMarkdown("<note>\n\n(*)Note text\n\n</note>");
	const bar = toolbar(sharedPage);
	for (const name of ["Title", "Type", "Collapse", "Delete"])
		await expect(bar.getByRole("button", { name, exact: true })).toBeVisible();
	await editor.press("Shift+ArrowRight");
	await expect(bar.getByRole("button", { name: "Bold", exact: true })).toBeVisible();
	await expect(bar.getByRole("button", { name: "Type", exact: true })).toBeHidden();
});

editorTest("code actions omit copy while the block offers copy on hover", async ({ editor, sharedPage }) => {
	await editor.setMarkdown("```js\nconst answer = 42;(*)\n```");
	const bar = toolbar(sharedPage);
	await expect(bar.getByRole("button", { name: "Language", exact: true })).toBeVisible();
	await expect(bar.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
	await expect(bar.getByRole("button", { name: /copy/i })).toHaveCount(0);
	await sharedPage.getByText("const answer = 42;", { exact: true }).hover();
	await expect(sharedPage.getByRole("button", { name: "Click to copy", exact: true })).toBeVisible();
});

editorTest("nested code uses the nearest container", async ({ editor, sharedPage }) => {
	await editor.setMarkdown("<note>\n\n```js\nconst answer = 42;(*)\n```\n\n</note>");
	await expect(toolbar(sharedPage).getByRole("button", { name: "Language", exact: true })).toBeVisible();
	await expect(toolbar(sharedPage).getByRole("button", { name: "Type", exact: true })).toBeHidden();
});

editorTest("code toolbar keeps its controls throughout the exit animation", async ({ editor, sharedPage }) => {
	await editor.setMarkdown("```js\nconst answer = 42;(*)\n```\n\nAfter code");
	const bar = toolbar(sharedPage);
	await expect(bar.getByRole("button", { name: "Language", exact: true })).toBeVisible();
	const [frames] = await Promise.all([
		bar.evaluate(async (element) => {
			const frames: (string | null)[][] = [];
			while (element.isConnected) {
				frames.push(
					Array.from(element.querySelectorAll("button"), (button) => button.getAttribute("aria-label")),
				);
				await new Promise(requestAnimationFrame);
			}
			return frames;
		}),
		sharedPage.getByText("After code", { exact: true }).click(),
	]);
	expect(frames.length).toBeGreaterThan(0);
	for (const labels of frames) {
		expect(labels).toContain("Language");
		expect(labels).not.toContain("Bold");
	}
	await expect(bar).toBeHidden();
});

editorTest("inline image converts to a block with the same file", async ({ editor, sharedPage }) => {
	await editor.setMarkdown("Before ![Toolbar picture](./img.png){width=20px height=20px} after");
	await picture(sharedPage).click();
	const bar = toolbar(sharedPage);
	await expect(bar.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
	await bar.getByRole("button", { name: "Inline to block image", exact: true }).click();
	await editor.assertMarkdownContains(/Before\s*\n\n!\[Toolbar picture\]\(\.\/img\.png\).*\n\n after/);
	await expect(editor.body).toBeFocused();
	await expect(bar.getByRole("button", { name: "Caption", exact: true })).toBeVisible();
	await expect(bar.getByRole("button", { name: "Inline to block image", exact: true })).toHaveCount(0);

	await sharedPage.reload();
	await expect(editor.body).toBeVisible();
	await expect(picture(sharedPage)).toBeVisible();
});

editorTest("block image joins the paragraph above and stays inline on reload", async ({ editor, sharedPage }) => {
	await editor.setMarkdown(content);
	await picture(sharedPage).click();
	await toolbar(sharedPage).getByRole("button", { name: "Block to inline image", exact: true }).click();
	await editor.assertMarkdownContains(
		"Before image ![Toolbar picture](./img.png){width=200px height=200px}\n\nAfter image",
	);
	const toBlock = toolbar(sharedPage).getByRole("button", { name: "Inline to block image", exact: true });
	await expect(toBlock).toBeVisible();

	await sharedPage.reload();
	await expect(editor.body).toBeVisible();
	await picture(sharedPage).click();
	await expect(toBlock).toBeVisible();
});

editorTest("undo right after turning a block image inline puts it back", async ({ editor, sharedPage }) => {
	await editor.setMarkdown(content);
	await picture(sharedPage).click();
	await toolbar(sharedPage).getByRole("button", { name: "Block to inline image", exact: true }).click();
	await expect(editor.body).toBeFocused();
	await editor.press("ControlOrMeta+Z");
	await editor.assertMarkdownContains(
		"Before image\n\n![Toolbar picture](./img.png){width=200px height=200px}\n\nAfter image",
	);
});

editorTest("block image with no text beside it cannot turn inline and says why", async ({ editor, sharedPage }) => {
	await editor.setMarkdown(image);
	await picture(sharedPage).click();
	const toInline = toolbar(sharedPage).getByRole("button", { name: "Block to inline image", exact: true });
	await expect(toInline).toHaveAttribute("aria-disabled", "true");
	await expect(async () => {
		await sharedPage.mouse.move(0, 0);
		await toInline.hover();
		await expect(
			sharedPage.getByRole("tooltip").getByText("Add a paragraph with text above or below the image"),
		).toBeVisible({ timeout: TOOLTIP_REVEAL });
	}).toPass();
});

for (const [name, markdown] of [
	["note", "<note>\n\n(*)Note text\n\n</note>"],
	["code", "```js\nconst answer = 42;(*)\n```"],
]) {
	editorTest(`cursor in ${name} keeps the main mobile toolbar`, async ({ editor, sharedPage }) => {
		const viewport = sharedPage.viewportSize();
		await sharedPage.setViewportSize({ width: 390, height: 844 });
		try {
			await editor.setMarkdown(markdown);
			await expect(
				sharedPage.getByTestId("editor-toolbar").getByRole("button", { name: "Bold", exact: true }),
			).toBeVisible();
			await expect(sharedPage.getByRole("button", { name: "Delete", exact: true })).toBeHidden();
		} finally {
			if (viewport) await sharedPage.setViewportSize(viewport);
		}
	});
}

editorTest("selected image shows block actions in the mobile bottom toolbar", async ({ editor, sharedPage }) => {
	const viewport = sharedPage.viewportSize();
	await sharedPage.setViewportSize({ width: 390, height: 844 });
	try {
		await editor.setMarkdown(content);
		await picture(sharedPage).click();
		await expect(
			sharedPage.getByRole("toolbar").getByRole("button", { name: "Delete", exact: true }),
		).toBeVisible();
		await expect(toolbar(sharedPage)).toHaveCount(0);
	} finally {
		if (viewport) await sharedPage.setViewportSize(viewport);
	}
});

editorTest("read-only image has no editing toolbar", async ({ editor, sharedPage, catalogPage }) => {
	await editor.setMarkdown(content);
	// Read-only the way the app gets it, at boot. Flipped under the running page instead, the git status
	// refresh the edits above had armed fired into read-only, which refuses it, and the error dialog
	// covered the picture. The next test's reset clears the flag along with the rest of the storage.
	await sharedPage.evaluate(() => window.localStorage.setItem("READ_ONLY", "1"));
	await sharedPage.reload();
	await catalogPage.waitForLoad();

	await expect(editor.body).toHaveCount(0);
	await picture(sharedPage).click();
	await expect(toolbar(sharedPage)).toHaveCount(0);
});

editorTest("caption editing keeps the image toolbar selected", async ({ editor, sharedPage }) => {
	await editor.setMarkdown(content);
	await picture(sharedPage).click();
	const bar = toolbar(sharedPage);
	const captionButton = bar.getByRole("button", { name: "Caption", exact: true });
	await expect(captionButton).toHaveAttribute("aria-pressed", "false");
	await captionButton.click();
	await expect(captionButton).toHaveAttribute("aria-pressed", "true");
	await expect(captionButton).toHaveAttribute("data-state", "on");
	const caption = sharedPage.getByPlaceholder("Caption", { exact: true });
	await expect(caption).toBeFocused();
	await caption.fill("Image caption");
	await expect(bar.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
	await caption.press("Enter");
	await editor.assertMarkdownContains('"Image caption"');
	await sharedPage.getByText("After image", { exact: true }).click();
	await picture(sharedPage).click();
	await expect(captionButton).toHaveAttribute("aria-pressed", "true");
	await captionButton.click();
	await expect(captionButton).toHaveAttribute("aria-pressed", "true");
	await sharedPage.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }).click();
	await expect(captionButton).toHaveAttribute("aria-pressed", "false");
	await expect(captionButton).toHaveAttribute("data-state", "off");
});

editorTest("code language menu searches and applies a language", async ({ editor, sharedPage }) => {
	await editor.setMarkdown("```js\nconst answer = 42;(*)\n```");
	await toolbar(sharedPage).getByRole("button", { name: "Language", exact: true }).click();
	const search = sharedPage.getByPlaceholder("Enter query", { exact: true });
	await search.fill("Python");
	await search.press("Escape");
	await expect(search).toBeHidden();
	await toolbar(sharedPage).getByRole("button", { name: "Language", exact: true }).click();
	await expect(search).toHaveValue("");
	await expect(sharedPage.getByRole("menuitem", { name: "JavaScript", exact: true })).toBeVisible();
	await search.fill("Python");
	await search.press("ArrowDown");
	const python = sharedPage.getByRole("menuitem", { name: "Python", exact: true });
	await expect(python).toBeFocused();
	await python.press("Enter");
	await editor.assertMarkdownContains("```python");
});
