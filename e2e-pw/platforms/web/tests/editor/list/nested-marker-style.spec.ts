import { expect, type Locator } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const content = md`
	1. level one

	   1. level two

	      1. level three
`;

/** First item of the ordered list nested `depth` levels deep, counting the outermost list as depth 1. */
const firstItemAtDepth = (scope: Locator, depth: number): Locator => {
	let list = scope.getByRole("list").first();
	for (let level = 1; level < depth; level++) list = list.getByRole("list").first();
	return list.getByRole("listitem").first();
};

const markerStyle = (item: Locator) => item.evaluate((li) => getComputedStyle(li, "::before").content);

editorTest.describe("Nested ordered list markers", () => {
	// What the reader sees is the marker style of the level: digits, then letters, then roman numerals.
	editorTest("each nesting level counts in its own style", async ({ editor }) => {
		await editor.setMarkdown(content);

		// The top level counts in digits. `counter(listitem)` and `counter(listitem, decimal)` are the
		// same marker on screen, so either spelling passes — this level is a guard, not the defect.
		await expect
			.poll(() => markerStyle(firstItemAtDepth(editor.body, 1)))
			.toMatch(/^counter\(listitem(, decimal)?\)$/);

		await expect.poll(() => markerStyle(firstItemAtDepth(editor.body, 2))).toBe("counter(listitem, lower-latin)");
		await expect.poll(() => markerStyle(firstItemAtDepth(editor.body, 3))).toBe("counter(listitem, lower-roman)");
	});
});
