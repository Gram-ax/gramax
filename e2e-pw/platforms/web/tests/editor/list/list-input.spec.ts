import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Ordered list start number typed and continued", () => {
	editorTest("typing `7. ` starts a list at 7", async ({ editor }) => {
		await editor.type("7.");
		await editor.press("Space");
		await editor.type("a");
		await editor.assertMarkdown("7. a");
	});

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

	editorTest("a marker longer than nine digits stays text", async ({ editor }) => {
		await editor.type("1234567890.");
		await editor.press("Space");
		await editor.assertMarkdown("1234567890\\.");
	});

	editorTest("pasted HTML list past the domain is clamped", async ({ editor }) => {
		await editor.pasteHtml('<ol start="1000000000"><li>a</li></ol>');
		await editor.assertMarkdown("999999999. a");
	});

	editorTest("pasted HTML list with a negative start begins at 0", async ({ editor }) => {
		await editor.pasteHtml('<ol start="-1"><li>a</li></ol>');
		await editor.assertMarkdown("0. a");
	});

	editorTest("pasted text with a marker past the domain stays text", async ({ editor }) => {
		await editor.pasteText("1000000000. a");
		await editor.assertMarkdown("1000000000\\. a");
	});

	editorTest(
		"an explanation typed into the middle of a list leaves the second part counting on",
		async ({ editor }) => {
			await editor.setMarkdown(md`
			1. a
			2. b(*)
			3. c
			4. d
		`);
			await editor.press("Enter");
			await editor.press("Enter");
			await editor.type("Пояснение");
			await editor.assertMarkdown(md`
			1. a
			2. b

			Пояснение

			3. c
			4. d
		`);
		},
	);

	editorTest(
		"a new item in the first list shifts the lists that continue it, undo takes it back",
		async ({ editor }) => {
			const before = md`
			1. a(*)
			2. b

			x

			3. c
			4. d

			y

			5. e
		`;
			await editor.setMarkdown(before);
			// setMarkdown places the cursor by typing and deleting a marker at the end of "a"; history would group an
			// adjacent Enter there into the same undo step, so the new item is typed at the end of "b" instead.
			await editor.press("ArrowDown");
			await editor.press("End");
			await editor.press("Enter");
			await editor.type("new");
			await editor.assertMarkdown(md`
			1. a
			2. b
			3. new

			x

			4. c
			5. d

			y

			6. e
		`);
			await editor.press("ControlOrMeta+z");
			await editor.assertMarkdown(before);
		},
	);

	editorTest(
		"Enter twice at the end of the list leaves it, and the chain follows the shrunken list",
		async ({ editor }) => {
			await editor.setMarkdown(md`
			1. a(*)
			2. b

			x

			3. c

			y

			4. d
		`);
			await editor.press("ArrowDown");
			await editor.press("End");
			await editor.press("Enter");
			await editor.press("Enter");
			await editor.type("p");
			await editor.assertMarkdown(md`
			1. a
			2. b

			p

			x

			3. c

			y

			4. d
		`);
		},
	);
});
