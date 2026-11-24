import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Task List", () => {
	editorTest("task lists are created, converted and lifted", async ({ editor, sharedPage }) => {
		await editorTest.step("create via hotkey Ctrl+Shift+9", async () => {
			await editor.setMarkdown("(*)");
			await editor.press("ControlOrMeta+Shift+9");
			await editor.type("checkbox");
			await editor.assertMarkdown("- [ ] checkbox");
		});

		await editorTest.step("create via [ ] prefix", async () => {
			await editor.setMarkdown("(*)");
			await editor.type("[ ]");
			await editor.press("Space");
			await editor.type("checkbox");
			await editor.assertMarkdown("- [ ] checkbox");
		});

		await editorTest.step("create via toolbar", async () => {
			await editor.setMarkdown("(*)");
			await editor.clickToolbar("lists");
			await sharedPage.getByRole("menuitemradio", { name: /Tasks/ }).click();
			await editor.type("checkbox");
			await editor.assertMarkdown("- [ ] checkbox");
		});

		await editorTest.step("add checked item after empty line", async () => {
			await editor.setMarkdown(md`
				* [ ] checkbox

				(*)
			`);
			await editor.type("[x]");
			await editor.press("Space");
			await editor.type("text");
			await editor.assertMarkdown(md`
				- [ ] checkbox
				- [x] text
			`);
		});

		await editorTest.step("lift nested task list via hotkey", async () => {
			await editor.setMarkdown(md`
				* [ ] parsley

				   * [ ] cucumber(*)

				      * [ ] orange

				      * [ ] tangerine

				      * [ ] grape
			`);
			await editor.press("ControlOrMeta+Shift+9");
			await editor.assertMarkdown(md`
				- [ ] parsley
				- [ ] cucumber
				  - [ ] orange
				  - [ ] tangerine
				  - [ ] grape
			`);
		});

		await editorTest.step("convert bullet list to task list via hotkey", async () => {
			await editor.setMarkdown(md`
				-  parsley

				-  (*)
			`);
			await editor.press("ControlOrMeta+Shift+9");
			await editor.assertMarkdown(md`
				- [ ] parsley
				- [ ]${" "}
			`);
		});

		await editorTest.step("convert bullet list to task list via toolbar", async () => {
			await editor.setMarkdown(md`
				-  parsley

				-  (*)
			`);
			await editor.clickToolbar("lists");
			await sharedPage.getByRole("menuitemradio", { name: /Tasks/ }).click();
			await editor.assertMarkdown(md`
				- [ ] parsley
				- [ ]${" "}
			`);
		});
	});
});
