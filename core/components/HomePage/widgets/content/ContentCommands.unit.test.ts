import { NoteType } from "@ext/markdown/elements/note/render/component/Note";
import { validContentNode } from "@ext/workspace/layout/validateContentWidget";
import { Editor } from "@tiptap/core";
import { getContentExtensions } from "./contentExtensions";

jest.mock("@ext/markdown/elements/link/edit/logic/LinkHoverTooltipManager", () => ({
	LinkHoverTooltipManager: jest.fn(),
}));

const cases: [string, (editor: Editor) => boolean, string][] = [
	["bold", (e) => e.commands.toggleStrong(), "strong"],
	["italic", (e) => e.commands.toggleItalic(), "em"],
	["strike", (e) => e.commands.toggleStrike(), "s"],
	["inline code", (e) => e.commands.toggleCode(), "code"],
	["highlight", (e) => e.commands.setHighlight({ color: "yellow" }), "highlight"],
	["bullet list", (e) => e.commands.toggleBulletList(), "bulletList"],
	["ordered list", (e) => e.commands.toggleOrderedList(), "orderedList"],
	["task list", (e) => e.commands.toggleTaskList(), "taskList"],
	["code block", (e) => e.commands.toggleCodeBlock(), "code_block"],
	["tabs", (e) => e.commands.setTabs(), "tabs"],
	["HTML", (e) => e.commands.setHTML({ content: "<p>HTML</p>" }), "html"],
	["icon", (e) => e.commands.setIcon({ code: "star" }), "icon"],
	["video", (e) => e.commands.setVideo(), "video"],
	["OpenAPI", (e) => e.commands.setOpenApi({ src: "spec.yaml" }), "openapi"],
	["drawio", (e) => e.commands.setDrawio({ src: "diagram.svg" }), "drawio"],
	["table", (e) => e.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: false }), "table"],
	...[2, 3, 4].map(
		(level) =>
			[`heading ${level}`, (e: Editor) => e.commands.toggleHeading({ level: level as 2 }), "heading"] as [
				string,
				(e: Editor) => boolean,
				string,
			],
	),
	...Object.values(NoteType)
		.filter((type) => type !== NoteType.hotfixes)
		.map(
			(type) =>
				[`note ${type}`, (e: Editor) => e.commands.toggleNote(type), "note"] as [
					string,
					(e: Editor) => boolean,
					string,
				],
		),
];

test.each(cases)("%s survives saving, reload and undo", (_name, apply, expected) => {
	const editor = new Editor({
		extensions: getContentExtensions(true),
		content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Sample text" }] }] },
	});
	try {
		editor.commands.setTextSelection(
			["strong", "em", "s", "code", "highlight"].includes(expected) ? { from: 1, to: 12 } : 1,
		);
		const original = editor.getJSON();
		expect(apply(editor)).toBeTruthy();
		const json = editor.getJSON();
		expect(JSON.stringify(json)).toContain(`"type":"${expected}"`);
		expect(validContentNode(json)).toBe(true);
		const restored = editor.schema.nodeFromJSON(JSON.parse(JSON.stringify(json)));
		restored.check();
		expect(restored.eq(editor.state.doc)).toBe(true);
		expect(editor.commands.undo()).toBe(true);
		expect(editor.getJSON()).toEqual(original);
	} finally {
		editor.destroy();
	}
});
