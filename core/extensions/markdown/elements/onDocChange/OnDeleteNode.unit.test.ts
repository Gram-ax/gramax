import { convertImageToInline } from "@ext/markdown/elements/image/edit/logic/convertToInline";
import { convertInlineImageToBlock } from "@ext/markdown/elements/inlineImage/edit/logic/convertToBlock";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor, type JSONContent, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";
import type { Command } from "@tiptap/pm/state";
import OnDeleteNode from "./OnDeleteNode";

const Picture = Node.create({
	name: "image",
	group: "block",
	atom: true,
	addAttributes: () => ({ src: {}, alt: { default: null }, title: { default: null }, objects: { default: [] } }),
	renderHTML: () => ["img"],
});

const InlinePicture = Node.create({
	name: "inlineImage",
	group: "inline",
	inline: true,
	atom: true,
	addAttributes: () => ({ src: {}, alt: { default: null }, title: { default: null } }),
	renderHTML: () => ["img"],
});

const VideoBlock = Node.create({
	name: "video",
	group: "block",
	atom: true,
	addAttributes: () => ({ path: { default: null }, cover: { default: null } }),
	renderHTML: () => ["video"],
});

const picture = { src: "./img.png" };
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const text = (value: string): JSONContent => ({ type: "text", text: value });

/** Opens an editor on the picture and returns the files the editor would delete. */
const open = (...blocks: JSONContent[]) => {
	const deleted: string[] = [];
	const editor = new Editor({
		element: document.createElement("div"),
		content: { type: "doc", content: [paragraph(text("Title")), ...blocks] },
		extensions: [
			Document.extend({ content: "paragraph block+" }),
			Paragraph,
			Text,
			Picture,
			InlinePicture,
			VideoBlock,
			UndoRedo,
			OnDeleteNode.configure({
				onDeleteNodes: (nodes) =>
					deleted.push(...nodes.filter((node) => node.attrs.src).map((node) => node.attrs.src)),
			}),
		],
	});
	editor.state.doc.descendants((node, pos) => {
		if (node.attrs.src) editor.commands.setNodeSelection(pos);
	});
	const run = (command: Command) => editor.commands.command(({ state, dispatch }) => command(state, dispatch));
	return { editor, deleted, run };
};

describe("Files of pictures in the editor", () => {
	test("a deleted picture takes its file with it", () => {
		const { editor, deleted } = open(paragraph(text("Before")), { type: "image", attrs: picture });

		editor.commands.deleteSelection();

		expect(deleted).toEqual(["./img.png"]);
	});

	test.each<[string, JSONContent[], Command]>([
		["inline", [paragraph(text("Before")), { type: "image", attrs: picture }], convertImageToInline()],
		[
			"into a block",
			[paragraph(text("Before "), { type: "inlineImage", attrs: picture }, text(" after"))],
			convertInlineImageToBlock,
		],
	])("a picture turned %s keeps its file, and so does the undo", (_, blocks, convert) => {
		const { editor, deleted, run } = open(...blocks);
		const before = editor.getJSON();

		expect(run(convert)).toBe(true);
		expect(editor.getJSON()).not.toEqual(before);
		editor.commands.undo();

		expect(editor.getJSON()).toEqual(before);
		expect(deleted).toEqual([]);
	});

	test("a deleted picture leaves its file to a video that shows it as its cover", () => {
		const cover = { type: "video", attrs: { path: "./clip.mp4", cover: "./img.png" } };
		const { editor, deleted } = open(cover, { type: "image", attrs: picture });

		editor.commands.deleteSelection();

		expect(deleted).toEqual([]);
	});

	test("a picture whose file another picture of the article still shows leaves the file", () => {
		const { editor, deleted } = open(
			paragraph(text("Before")),
			{ type: "image", attrs: picture },
			{ type: "image", attrs: picture },
		);

		editor.commands.deleteSelection();

		expect(deleted).toEqual([]);
	});
});
