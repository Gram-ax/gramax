import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Bullet List", () => {
	editorTest("bullet lists are created, converted, split and lifted", async ({ editor, sharedPage }) => {
		await editorTest.step("create via hotkey Ctrl+Shift+8", async () => {
			await editor.setMarkdown("(*)");
			await editor.press("ControlOrMeta+Shift+8");
			await editor.type("text");
			await editor.assertMarkdown("- text");
		});

		await editorTest.step("create via dash-space", async () => {
			await editor.setMarkdown("(*)");
			await editor.type("-");
			await editor.press("Space");
			await editor.type("text");
			await editor.assertMarkdown("- text");
		});

		await editorTest.step("add items after empty line", async () => {
			await editor.setMarkdown(md`
				-  text

				(*)
			`);
			await editor.type("-");
			await editor.press("Space");
			await editor.type("text");
			await editor.assertMarkdown(md`
				- text
				- text
			`);
		});

		await editorTest.step("convert ordered list to bullet list", async () => {
			await editor.setMarkdown(md`
				1. text

				2. banana(*)

				   1. text
			`);
			await editor.press("ControlOrMeta+Shift+8");
			await editor.assertMarkdown(md`
				- text
				- banana
				  1. text
			`);
		});

		await editorTest.step("split bullet list via hotkey", async () => {
			await editor.setMarkdown(md`
				-  text

				-  test(*)

				   -  text
			`);
			await editor.press("ControlOrMeta+Shift+8");
			await editor.assertMarkdown(md`
				- text

				test

				- text
			`);
		});

		await editorTest.step("split bullet list via toolbar", async () => {
			await editor.setMarkdown(md`
				-  text

				-  orange(*)

				   -  text
			`);
			await editor.clickToolbar("lists");
			await sharedPage.getByRole("menuitemradio", { name: /Bullet/ }).click();
			await editor.assertMarkdown(md`
				- text

				orange

				- text
			`);
		});

		await editorTest.step("lift nested bullet list via hotkey", async () => {
			await editor.setMarkdown(md`
				-  parsley

				   -  cucumber(*)

				      -  orange

				      -  tangerine

				      -  grape
			`);
			await editor.press("ControlOrMeta+Shift+8");
			await editor.assertMarkdown(md`
				- parsley
				- cucumber
				  - orange
				  - tangerine
				  - grape
			`);
		});
	});
});
