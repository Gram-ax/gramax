import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Ordered List", () => {
	editorTest("ordered lists are created, converted, split and lifted", async ({ editor, sharedPage }) => {
		await editorTest.step("create via hotkey Ctrl+Shift+7", async () => {
			await editor.setMarkdown("(*)");
			await editor.press("ControlOrMeta+Shift+7");
			await editor.type("test");
			await editor.assertMarkdown("1. test");
		});

		await editorTest.step("create via 1. prefix", async () => {
			await editor.setMarkdown("(*)");
			await editor.type("1.");
			await editor.press("Space");
			await editor.type("text");
			await editor.assertMarkdown("1. text");
		});

		await editorTest.step("create via toolbar", async () => {
			await editor.setMarkdown("(*)");
			await editor.clickToolbar("lists");
			await sharedPage.getByRole("menuitemradio", { name: /Numbered/ }).click();
			await editor.type("text");
			await editor.assertMarkdown("1. text");
		});

		await editorTest.step("convert bullet list to ordered list", async () => {
			await editor.setMarkdown(md`
				-  text

				-  text(*)

				    -  text
			`);
			await editor.press("ControlOrMeta+Shift+7");
			await editor.assertMarkdown(md`
				1. text
				2. text
				   - text
			`);
		});

		await editorTest.step("split ordered list via hotkey", async () => {
			await editor.setMarkdown(md`
				1. apple

				2. test(*)

				   1. text
			`);
			await editor.press("ControlOrMeta+Shift+7");
			await editor.assertMarkdown(md`
				1. apple

				test

				1. text
			`);
		});

		await editorTest.step("split ordered list via toolbar", async () => {
			await editor.setMarkdown(md`
				1. text

				2. orange(*)

				   1. text
			`);
			await editor.clickToolbar("lists");
			await sharedPage.getByRole("menuitemradio", { name: /Numbered/ }).click();
			await editor.assertMarkdown(md`
				1. text

				orange

				1. text
			`);
		});

		await editorTest.step("lift nested ordered list via hotkey", async () => {
			await editor.setMarkdown(md`
				1. parsley

				   1. cucumber(*)

				      1. orange

				      2. tangerine

				      3. grape
			`);
			await editor.press("ControlOrMeta+Shift+7");
			await editor.assertMarkdown(md`
				1. parsley
				2. cucumber
				   1. orange
				   2. tangerine
				   3. grape
			`);
		});
	});
});
