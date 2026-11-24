import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("List Enter", () => {
	editorTest("Enter inside a list adds, splits, lifts and drops items", async ({ editor, sharedPage }) => {
		await editorTest.step("create new item with Enter", async () => {
			await editor.setMarkdown("(*)");
			await editor.clickToolbar("lists");
			await sharedPage.getByRole("menuitemradio", { name: /Bullet/ }).click();
			await editor.type("Orange");
			await editor.press("Enter");
			await editor.assertMarkdown(md`
				- Orange
				-${" "}
			`);
		});

		await editorTest.step("split content on Enter", async () => {
			await editor.setMarkdown(md`
				-  Tangerine

				-  Orange(*)Banana
			`);
			await editor.press("Enter");
			await editor.assertMarkdown(md`
				- Tangerine
				- Orange
				- Banana
			`);
		});

		await editorTest.step("lower nesting level on Enter in empty nested item", async () => {
			await editor.setMarkdown(md`
				-  Tangerine

				   -  Orange

				   -  (*)
			`);
			await editor.press("Enter");
			await editor.assertMarkdown(md`
				- Tangerine
				  - Orange
				-${" "}
			`);
		});

		await editorTest.step("delete item on Enter in empty last item", async () => {
			await editor.setMarkdown(md`
				-  Tangerine

				-  Orange

				-  (*)
			`);
			await editor.press("Enter");
			await editor.assertMarkdown(md`
				- Tangerine
				- Orange
			`);
		});
	});
});
