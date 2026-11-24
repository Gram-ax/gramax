import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const bodyOutline = () => {
	const blocks: string[] = [];
	window.debug.editor.state.doc.forEach((node, _offset, index) => {
		if (index === 0) return;
		const children: string[] = [];
		node.forEach((child) => children.push(child.firstChild?.type.name ?? child.type.name));
		blocks.push(node.type.name === "bulletList" ? `bulletList(${children.join(",")})` : node.type.name);
	});
	return blocks.join(" ");
};

const selectBodyBlock = (index: number) => {
	const editor = window.debug.editor;
	editor.commands.focus();
	editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize + index);
};

editorTest.describe("Bullet list on a selected block", () => {
	editorTest("wraps the first diagram of the article", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			\`\`\`mermaid
			graph TD; A-->B
			\`\`\`

			\`\`\`mermaid
			graph TD; C-->D
			\`\`\`
		`);
		await sharedPage.evaluate(selectBodyBlock, 0);
		await editor.press("ControlOrMeta+Shift+8");

		await expect.poll(() => sharedPage.evaluate(bodyOutline)).toBe("bulletList(diagrams) diagrams");
	});

	editorTest("wraps the first paragraph of the article", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			first

			second
		`);
		await sharedPage.evaluate(selectBodyBlock, 0);
		await editor.press("ControlOrMeta+Shift+8");

		await editor.assertMarkdown(md`
			- first

			second
		`);
	});

	editorTest("wraps every block of a select-all selection", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			first

			second
		`);
		await sharedPage.evaluate(() => {
			const editor = window.debug.editor;
			const { doc } = editor.state;
			editor.commands.focus();
			editor.commands.setTextSelection({ from: doc.child(0).nodeSize, to: doc.content.size });
		});
		await editor.press("ControlOrMeta+Shift+8");

		await editor.assertMarkdown(md`
			- first
			- second
		`);
	});
});
