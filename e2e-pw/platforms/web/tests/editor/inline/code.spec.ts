import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Code", () => {
	editorTest("inline code and code blocks are made from text", async ({ editor }) => {
		await editorTest.step("create inline code from selection", async () => {
			await editor.setMarkdown("Orange(*)");
			await editor.press("ControlOrMeta+Shift+ArrowLeft");
			await editor.clickToolbar("code");
			await editor.assertMarkdown("`Orange`");
		});

		await editorTest.step("create code block from paragraph", async () => {
			await editor.setMarkdown("Tangerine(*)");
			await editor.clickToolbar("code");
			await editor.assertMarkdown(md`
				\`\`\`
				Tangerine
				\`\`\`
			`);
		});

		await editorTest.step("create code block from multiple paragraphs", async () => {
			await editor.setMarkdown(md`
				Orange

				Tangerine

				Lemon(*)
			`);
			await editor.press("ControlOrMeta+A");
			await editor.clickToolbar("code");
			await editor.assertMarkdown(md`
				\`\`\`
				Orange
				Tangerine
				Lemon
				\`\`\`
			`);
		});

		await editorTest.step("create code block via backtick snippet", async () => {
			await editor.setMarkdown(md`
				Orange

				Tangerine

				(*)
			`);
			await editor.type("```typescript");
			await editor.press("Space");
			await editor.assertMarkdown(md`
				Orange

				Tangerine

				\`\`\`typescript
				\`\`\`
			`);
		});
	});
});
