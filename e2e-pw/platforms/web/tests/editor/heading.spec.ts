import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Headings", () => {
	editorTest("headings are made, split, escaped in lists and merged away", async ({ editor }) => {
		await editorTest.step("turn paragraph into heading via hotkey", async () => {
			await editor.setMarkdown(md`
				text(*)

				text
			`);
			await editor.press("ControlOrMeta+Alt+2");
			await editor.assertMarkdown(md`
				## text

				text
			`);
		});

		await editorTest.step("press Enter inside heading", async () => {
			await editor.setMarkdown("## te(*)xt");
			await editor.press("Enter");
			await editor.assertMarkdown(md`
				## te

				xt
			`);
		});

		await editorTest.step("press Enter at start of heading", async () => {
			await editor.setMarkdown("## (*)text");
			await editor.press("Enter");
			await editor.assertMarkdown(md`


				## text
			`);
		});

		await editorTest.step("heading in list stays escaped", async () => {
			await editor.setMarkdown(md`
				-  first

				   -  second

				      \\##(*)
			`);
			await editor.press("Space");
			await editor.type("after");
			await editor.assertMarkdown(md`
				- first
				  - second

				    \\## after
			`);
		});

		await editorTest.step("delete heading and merge with previous element", async () => {
			await editor.setMarkdown(md`
				another text

				## text(*)
			`);
			await editor.press("ControlOrMeta+Shift+ArrowLeft Backspace Backspace");
			await editor.type("after");
			await editor.assertMarkdown("another textafter");
		});
	});

	editorTest("backspace at start second child of article merge content to title", async ({ editor }) => {
		await editor.setMarkdown(md`
			(*)123
		`);
		await editor.press("Backspace ControlOrMeta+ArrowRight Enter");
		await editor.setMarkdown(md`
			(*)123
		`);
		await editor.press("Backspace ArrowRight Enter");
		await editor.assertMarkdown("23");
	});

	editorTest("backspace at start second child set focus to title", async ({ editor }) => {
		await editor.setMarkdown(md`
			(*)123
		`);
		await editor.press("Backspace ControlOrMeta+ArrowRight Enter");
		await editor.setMarkdown(md`
			(*)
		`);
		await editor.press("Backspace");
		await editor.type("23");
		await editor.press("ArrowLeft ArrowLeft Enter");
		await editor.assertMarkdown("23");
	});
});
