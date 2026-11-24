import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

// Backspace inside a list is unit-tested on the editor with every extension (handleBackspace.unit); this case
// needs the view block, which only the browser renders.
editorTest.describe("List Backspace", () => {
	editorTest("cursor to end of list with block element", async ({ editor }) => {
		await editor.setMarkdown(md`
			-  parsley

			   -  green onion

			   -  orange

			   -  tangerine

			   -  grape
			${" ".repeat(6)}
			${" ".repeat(6)}[view:::::List]

			(*)
		`);
		await editor.press("Backspace ArrowDown Backspace");
		await editor.assertMarkdown(md`
			- parsley
			  - green onion
			  - orange
			  - tangerine
			  - grape
		`);
	});
});
