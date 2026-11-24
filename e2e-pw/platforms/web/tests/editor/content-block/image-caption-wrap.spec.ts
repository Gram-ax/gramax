import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const IMAGE_BYTES = readFileSync(new URL("./data/img.png", import.meta.url));
const LONG_CAPTION = Array.from(
	{ length: 12 },
	(_, i) => `Caption sentence number ${i + 1} explains the picture.`,
).join(" ");

const INIT_MD = `before\n\n![](./img.png "${LONG_CAPTION}"){width=50px height=50px}\n\nafter`;

editorTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"img.png": Array.from(IMAGE_BYTES),
		},
	},
	initMd: INIT_MD,
	firstEnter: false,
});

const measure = (caption: HTMLElement) => {
	const lineHeight = parseFloat(getComputedStyle(caption).lineHeight);
	return {
		overflowsHorizontally: caption.scrollWidth > caption.clientWidth + 1,
		lines: Math.round(caption.getBoundingClientRect().height / lineHeight),
	};
};

editorTest.describe("Long image caption", () => {
	editorTest("wraps onto several lines instead of running off in one line", async ({ editor, sharedPage }) => {
		const caption = sharedPage.getByPlaceholder("Caption", { exact: true });
		await expect(caption).toHaveValue(LONG_CAPTION);

		await expect.poll(() => caption.evaluate(measure)).toMatchObject({ overflowsHorizontally: false });
		expect((await caption.evaluate(measure)).lines).toBeGreaterThan(1);

		await caption.click();
		await caption.press("End");
		await caption.press("Enter");
		await expect(caption).not.toBeFocused();
		await expect(caption).toHaveValue(LONG_CAPTION);
		await editor.forceSave();
		await expect(editor.markdown()).resolves.toContain(`"${LONG_CAPTION}"`);
	});

	editorTest("arrow down walks the wrapped lines before leaving the caption", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(INIT_MD);
		const caption = sharedPage.getByPlaceholder("Caption", { exact: true });
		await expect(caption).toHaveValue(LONG_CAPTION);
		await expect.poll(() => caption.evaluate(measure)).toMatchObject({ overflowsHorizontally: false });

		await caption.click();
		await caption.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
		await caption.press("ArrowDown");
		await expect(caption).toBeFocused();
		const caret = await caption.evaluate((el: HTMLTextAreaElement) => el.selectionEnd);
		expect(caret).toBeGreaterThan(0);
		expect(caret).toBeLessThan(LONG_CAPTION.length);

		for (let i = 0; i < 10 && (await caption.evaluate((el) => el === document.activeElement)); i++) {
			await caption.press("ArrowDown");
		}
		await expect(caption).not.toBeFocused();
	});

	editorTest("an image without a caption takes no extra height", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("before\n\n![](./img.png){width=50px height=50px}\n\nafter");
		await editor.forceSave();
		await sharedPage.reload();
		const caption = sharedPage.getByPlaceholder("Caption", { exact: true });
		await expect(caption).toHaveCount(1);
		await expect.poll(() => caption.evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
	});

	editorTest("pasting several lines keeps the caret where the text went", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(INIT_MD);
		const caption = sharedPage.getByPlaceholder("Caption", { exact: true });
		await expect(caption).toHaveValue(LONG_CAPTION);
		await caption.click();
		await caption.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(7, 7));
		await sharedPage.keyboard.insertText("X\nY");
		await sharedPage.keyboard.type("Z");
		await expect(caption).toHaveValue(`${LONG_CAPTION.slice(0, 7)}X YZ${LONG_CAPTION.slice(7)}`);
	});

	editorTest("wraps in browsers without field-sizing too", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(INIT_MD);
		await editor.forceSave();
		await sharedPage.addInitScript(() => {
			const supports = CSS.supports.bind(CSS);
			CSS.supports = ((...args: [string, string?]) =>
				args[0] === "field-sizing" ? false : supports(...args)) as typeof CSS.supports;
			document.addEventListener("DOMContentLoaded", () => {
				const style = document.createElement("style");
				style.textContent = ".resource-caption { field-sizing: fixed !important; }";
				document.head.append(style);
			});
		});
		await sharedPage.reload();

		const caption = sharedPage.getByPlaceholder("Caption", { exact: true });
		await expect(caption).toHaveValue(LONG_CAPTION);
		await expect.poll(() => caption.evaluate(measure)).toMatchObject({ overflowsHorizontally: false });
		expect((await caption.evaluate(measure)).lines).toBeGreaterThan(1);
	});
});
