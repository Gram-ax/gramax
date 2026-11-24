import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Code Block", () => {
	editorTest("copy from code block", async ({ editor }) => {
		await editor.setMarkdown(md`
			\`\`\`


			testo
			testo
			\`\`\`

			(*)
		`);
		await editor.press(
			"Backspace ControlOrMeta+Shift+ArrowLeft Shift+ArrowUp ControlOrMeta+C Backspace Enter Backspace",
		);
		await editor.press("ControlOrMeta+V");
		await editor.assertMarkdownContains(md`
			\`\`\`
			testo
			testo
			\`\`\`
		`);
	});

	editorTest("shift+enter inserts newline instead of splitting code block", async ({ editor }) => {
		await editor.clickToolbar("code");
		await expect(editor.editable.locator("pre")).toBeVisible();
		await editor.type("line1");
		await editor.press("Shift+Enter");
		await editor.type("line2");
		await editor.assertMarkdown(md`
			\`\`\`
			line1
			line2
			\`\`\`
		`);
	});

	editorTest("tab in code block", async ({ editor }) => {
		await editor.clickToolbar("code");
		await editor.press("Tab");
		await editor.type("testo");
		await editor.assertMarkdown(md`
			\`\`\`
			${"\t"}testo
			\`\`\`
		`);
	});

	editorTest("pressing the code block button leaves the focus in the text", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("text(*)");
		await expect(editor.proseMirror).toBeFocused();

		// Held down, the button gets no click: the command that would take the focus back never runs, so a
		// focus that left the text on press stays out and fails the check.
		await sharedPage.getByTestId("editor-toolbar").getByTestId("tb-code").hover();
		await sharedPage.mouse.down();
		await expect(editor.proseMirror).toBeFocused();
		await sharedPage.mouse.up();
	});

	editorTest("input rule", async ({ editor }) => {
		const markdowm = md`
			\`\`\`
			code
			\`\`\`
		`;
		await editor.type("    code");
		await editor.assertMarkdown(markdowm);
		await editor.setMarkdown("(*)code");
		await editor.type("    ");
		await editor.assertMarkdown(markdowm);
	});
});
