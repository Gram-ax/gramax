import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("List item to heading", () => {
	const singleItemCases = [
		{ name: "bullet list via hotkey", markdown: "-  text(*)", action: "hotkey" as const },
		{ name: "ordered list via hotkey", markdown: "1. text(*)", action: "hotkey" as const },
		{ name: "bullet list via toolbar", markdown: "-  text(*)", action: "toolbar" as const },
	];

	editorTest(
		"list items become headings, splitting or lifting the list around them",
		async ({ editor, sharedPage }) => {
			for (const { name, markdown, action } of singleItemCases)
				await editorTest.step(`convert single ${name} to H2`, async () => {
					await editor.setMarkdown(markdown);
					if (action === "hotkey") await editor.press("ControlOrMeta+Alt+2");
					else {
						await editor.clickToolbar("headers");
						await sharedPage.getByRole("menuitemradio", { name: /Heading 2/ }).click();
					}
					await editor.assertMarkdown("## text");
				});

			await editorTest.step("convert middle item splits the list", async () => {
				await editor.setMarkdown(md`
				-  first

				-  second(*)

				-  third
			`);
				await editor.press("ControlOrMeta+Alt+2");
				await editor.assertMarkdown(md`
				- first

				## second

				- third
			`);
			});

			await editorTest.step("convert first item leaves only trailing list", async () => {
				await editor.setMarkdown(md`
				-  first(*)

				-  second

				-  third
			`);
				await editor.press("ControlOrMeta+Alt+2");
				await editor.assertMarkdown(md`
				## first

				- second
				- third
			`);
			});

			await editorTest.step("convert last item leaves only preceding list", async () => {
				await editor.setMarkdown(md`
				-  first

				-  second

				-  last(*)
			`);
				await editor.press("ControlOrMeta+Alt+2");
				await editor.assertMarkdown(md`
				- first
				- second

				## last
			`);
			});

			await editorTest.step("convert item with nested sub-list lifts nested items", async () => {
				await editor.setMarkdown(md`
				-  parent(*)

				   -  child
			`);
				await editor.press("ControlOrMeta+Alt+2");
				await editor.assertMarkdown(md`
				## parent

				- child
			`);
			});

			await editorTest.step("convert multiple selected items to headings simultaneously", async () => {
				await editor.setMarkdown(md`
				-  first(*)

				-  second

				-  third
			`);
				await editor.press("Shift+ArrowDown");
				await editor.press("ControlOrMeta+Alt+2");
				await editor.assertMarkdown(md`
				## first

				## second

				- third
			`);
			});
		},
	);
});
