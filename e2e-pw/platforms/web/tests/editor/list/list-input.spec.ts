import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

// The input rules, the clamping of pasted starts and the chain of continued lists are unit-tested on the same
// editor (customOrderList.unit, orderListStart.unit, listContinuation.unit); this is the one path through the browser.
editorTest.describe("Ordered list start number typed and continued", () => {
	editorTest("typing `7. ` right under a list joins it as the next item", async ({ editor }) => {
		await editor.setMarkdown(md`
			1. a
			2. b

			(*)
		`);
		await editor.type("7.");
		await editor.press("Space");
		await editor.type("c");
		await editor.assertMarkdown(md`
			1. a
			2. b
			3. c
		`);
	});
});
