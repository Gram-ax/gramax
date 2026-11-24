import getCommentIdAtPosition, {
	getCommentRangeAtPosition,
} from "@ext/markdown/elements/comment/edit/logic/getCommentIdAtPosition";
import { Schema } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "inline*", group: "block", toDOM: () => ["p", 0] },
		note: {
			content: "block+",
			group: "block",
			attrs: { comment: { default: { id: null } } },
			toDOM: () => ["div", 0],
		},
		text: { group: "inline" },
	},
	marks: { comment: { attrs: { id: {} } } },
});

const stateOf = (doc) => EditorState.create({ doc });
const p = (text: string, marks = []) => schema.node("paragraph", null, [schema.text(text, marks)]);
const inside = (doc) => {
	let found: number = null;
	doc.descendants((node, pos) => {
		if (found === null && node.isText) found = pos + 1;
	});
	return found;
};

describe("a caret reports the comment it stands inside", () => {
	test("a caret in commented text reports that comment", () => {
		const doc = schema.node("doc", null, [p("привет", [schema.marks.comment.create({ id: "7" })])]);
		expect(getCommentIdAtPosition(stateOf(doc), inside(doc))).toEqual("7");
	});

	test("a caret inside a commented note reports the note's comment, not nothing", () => {
		const doc = schema.node("doc", null, [schema.node("note", { comment: { id: "7" } }, [p("привет")])]);
		expect(getCommentIdAtPosition(stateOf(doc), inside(doc))).toEqual("7");
	});

	test("a caret in plain text inside a plain note reports nothing", () => {
		const doc = schema.node("doc", null, [schema.node("note", null, [p("привет")])]);
		expect(getCommentIdAtPosition(stateOf(doc), inside(doc))).toBeNull();
	});
});

describe("the comment's range is found from a position inside it", () => {
	test("a position inside a commented note yields the note's own range", () => {
		const doc = schema.node("doc", null, [schema.node("note", { comment: { id: "7" } }, [p("привет")])]);
		const range = getCommentRangeAtPosition(stateOf(doc), inside(doc), "7");

		expect(range).toEqual({ from: 0, to: doc.firstChild.nodeSize });
	});

	test("a position beside a commented sibling still finds it", () => {
		const note = schema.node("note", { comment: { id: "7" } }, [p("привет")]);
		const doc = schema.node("doc", null, [note]);
		const range = getCommentRangeAtPosition(stateOf(doc), 0, "7");

		expect(range).toEqual({ from: 0, to: note.nodeSize });
	});
});
