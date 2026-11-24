import CommentBlockMark from "@ext/markdown/elements/comment/edit/logic/BlockMark";
import { type Node, Schema } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "inline*", group: "block", toDOM: () => ["p", 0] },
		// a container that may carry a comment on itself
		note: {
			content: "block+",
			group: "block",
			attrs: { comment: { default: { id: null } } },
			toDOM: () => ["div", 0],
		},
		// a container that may not — nothing gave it the attribute
		blockquote: { content: "block+", group: "block", toDOM: () => ["blockquote", 0] },
		// a text block that allows no marks inside, so the comment has nowhere to go but the node
		code_block: {
			content: "text*",
			group: "block",
			code: true,
			marks: "",
			attrs: { comment: { default: { id: null } } },
			toDOM: () => ["pre", ["code", 0]],
		},
		text: { group: "inline" },
	},
	marks: { comment: { attrs: { id: {} } } },
});

const p = (content: string) => schema.node("paragraph", null, [schema.text(content)]);

const docWith = (...blocks: Node[]) => schema.node("doc", null, blocks);

const setComment = (doc: Node, from: number, to: number, id = "1") => {
	const state = EditorState.create({ doc });
	const tr = state.tr;
	new CommentBlockMark(tr, schema.marks.comment).setMarkup({ from, to }, { id });
	return state.apply(tr).doc;
};

const deleteComment = (doc: Node, from: number, to: number) => {
	const state = EditorState.create({ doc });
	const tr = state.tr;
	new CommentBlockMark(tr, schema.marks.comment).deleteMarkup({ from, to });
	return state.apply(tr).doc;
};

/** where a piece of text sits, so the tests never hand-count positions */
const posOf = (doc: Node, needle: string) => {
	let found: { from: number; to: number } = null;
	doc.descendants((node, pos) => {
		if (found || !node.isText) return;
		const index = node.text.indexOf(needle);
		if (index < 0) return;
		found = { from: pos + index, to: pos + index + needle.length };
	});
	return found;
};

const nodeNamed = (doc: Node, name: string) => {
	let found: { node: Node; pos: number } = null;
	doc.descendants((node, pos) => {
		if (found || node.type.name !== name) return;
		found = { node, pos };
	});
	return found;
};

const commentedText = (doc: Node) => {
	const pieces: string[] = [];
	doc.descendants((node) => {
		if (!node.isText) return;
		if (node.marks.some((mark) => mark.type.name === "comment")) pieces.push(node.text);
	});
	return pieces;
};

const commentIdOf = (doc: Node, name: string) => nodeNamed(doc, name)?.node.attrs.comment?.id ?? null;

describe("a comment lands on the block only when the block is what was selected", () => {
	test("a few words inside a note are commented as text, and the note itself stays clean", () => {
		const doc = docWith(schema.node("note", null, [p("alpha beta gamma")]));
		const range = posOf(doc, "beta");

		const result = setComment(doc, range.from, range.to);

		expect(commentedText(result)).toEqual(["beta"]);
		expect(commentIdOf(result, "note")).toBeNull();
	});

	test("a note selected whole carries the comment itself and leaves its text unmarked", () => {
		const doc = docWith(schema.node("note", null, [p("alpha beta gamma")]));
		const note = nodeNamed(doc, "note");

		const result = setComment(doc, note.pos, note.pos + note.node.nodeSize);

		expect(commentIdOf(result, "note")).toEqual("1");
		expect(commentedText(result)).toEqual([]);
	});

	test("a code block takes the comment on the node even when only part of its code is selected", () => {
		const doc = docWith(schema.node("code_block", null, [schema.text("bun run test")]));
		const range = posOf(doc, "run");

		const result = setComment(doc, range.from, range.to);

		expect(commentIdOf(result, "code_block")).toEqual("1");
		expect(commentedText(result)).toEqual([]);
	});

	test("a block that cannot carry a comment passes it down instead of swallowing it", () => {
		const doc = docWith(schema.node("blockquote", null, [p("alpha beta")]));
		const quote = nodeNamed(doc, "blockquote");

		const result = setComment(doc, quote.pos, quote.pos + quote.node.nodeSize);

		expect(commentedText(result)).toEqual(["alpha beta"]);
	});

	test("a selection spanning a paragraph and a code block comments both, under one id", () => {
		const doc = docWith(p("look here"), schema.node("code_block", null, [schema.text("bun run test")]));

		const result = setComment(doc, 0, doc.content.size);

		expect(commentedText(result)).toEqual(["look here"]);
		expect(commentIdOf(result, "code_block")).toEqual("1");
	});

	test("removing a comment from inside a note clears the text and not the note", () => {
		const doc = docWith(schema.node("note", null, [p("alpha beta gamma")]));
		const range = posOf(doc, "beta");
		const commented = setComment(doc, range.from, range.to);

		const result = deleteComment(commented, range.from, range.to);

		expect(commentedText(result)).toEqual([]);
	});
});
