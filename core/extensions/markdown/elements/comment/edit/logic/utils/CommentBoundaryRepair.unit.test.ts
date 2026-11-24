import CommentBoundaryRepair from "@ext/markdown/elements/comment/edit/logic/utils/CommentBoundaryRepair";
import { type Mark, type Node, Schema } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "inline*", group: "block", toDOM: () => ["p", 0] },
		text: { group: "inline" },
	},
	marks: {
		comment: { attrs: { id: {} } },
		link: { attrs: { href: { default: "u" } } },
		code: {},
	},
});

const commentType = schema.marks.comment;

const comment = (id: string) => commentType.create({ id });
const link = () => schema.marks.link.create({ href: "u" });
const code = () => schema.marks.code.create();
const text = (content: string, marks: Mark[] = []) => schema.text(content, marks);
const paragraph = (...pieces: Node[]) => schema.node("doc", null, [schema.node("paragraph", null, pieces)]);
const article = (...paragraphs: Node[][]) =>
	schema.node(
		"doc",
		null,
		paragraphs.map((pieces) => schema.node("paragraph", null, pieces)),
	);

const stateOf = (doc: Node) => EditorState.create({ doc, plugins: [CommentBoundaryRepair(commentType)] });

/** Applies the mark and lets the document repair itself, the way the editor does. */
const applyMark = (doc: Node, mark: Mark, from: number, to: number) => {
	const state = stateOf(doc);
	const applied = state.apply(state.tr.addMark(from, to, mark));
	return applied.doc;
};

const rangeOf = (doc: Node, markName: string, id?: string) => {
	let from: number = null;
	let to: number = null;

	doc.descendants((node, pos) => {
		if (!node.isText) return;
		const found = node.marks.some(
			(mark) => mark.type.name === markName && (id === undefined || mark.attrs.id === id),
		);
		if (!found) return;

		from = from === null ? pos : Math.min(from, pos);
		to = Math.max(to ?? 0, pos + node.nodeSize);
	});

	return from === null ? null : { from, to };
};

describe("a comment contains an inline object whole or does not touch it at all", () => {
	test("a comment put over half a link grows to the far edge of the link", () => {
		//             1        10       17
		//             текст со |ссылкой|
		const doc = paragraph(text("текст со "), text("ссылкой", [link()]));

		const result = applyMark(doc, comment("1"), 1, 13);

		expect(rangeOf(result, "comment", "1")).toEqual({ from: 1, to: 17 });
		expect(rangeOf(result, "link")).toEqual({ from: 10, to: 17 });
	});

	test("a comment put over half an inline code grows to the far edge of the code", () => {
		const doc = paragraph(text("текст с "), text("кодом", [code()]));

		const result = applyMark(doc, comment("1"), 1, 11);

		expect(rangeOf(result, "comment", "1")).toEqual({ from: 1, to: 14 });
	});

	test("a comment over plain text keeps the boundaries it was given", () => {
		const doc = paragraph(text("весь абзац целиком"));

		const result = applyMark(doc, comment("1"), 1, 19);

		expect(rangeOf(result, "comment", "1")).toEqual({ from: 1, to: 19 });
	});

	test("a link made from inside a comment outwards moves the comment's boundary, not its own", () => {
		//             1      8
		//             |коммент|арий дальше
		const doc = paragraph(text("коммент", [comment("1")]), text("арий дальше"));

		const result = applyMark(doc, link(), 4, 12);

		expect(rangeOf(result, "link")).toEqual({ from: 4, to: 12 });
		expect(rangeOf(result, "comment", "1")).toEqual({ from: 1, to: 12 });
	});

	test("a link across two comments moves neither of them", () => {
		//             1           13   16            30
		//             |хвост одного| и |голова другого|
		const doc = paragraph(
			text("хвост одного", [comment("1")]),
			text(" и "),
			text("голова другого", [comment("2")]),
		);

		const result = applyMark(doc, link(), 7, 22);

		expect(rangeOf(result, "comment", "1")).toEqual({ from: 1, to: 13 });
		expect(rangeOf(result, "comment", "2")).toEqual({ from: 16, to: 30 });
	});
});

describe("only the edited part of the article is walked", () => {
	//                        1            14
	//                        первый абзац
	//                                        15         24      28   31
	//                                        текст со |ссыл|кой|
	//                                        |     comment    |
	const brokenFarAway = () =>
		article(
			[text("первый абзац")],
			[text("текст со ", [comment("1")]), text("ссыл", [comment("1"), link()]), text("кой", [link()])],
		);

	test("a boundary that came cut from the file is repaired by the first edit anywhere", () => {
		const state = stateOf(brokenFarAway());

		const applied = state.apply(state.tr.insertText("!", 3));

		expect(rangeOf(applied.doc, "comment", "1")).toEqual({ from: 16, to: 32 });
	});

	test("a link made after that first edit still moves the comment, though a mark step maps no position", () => {
		//                                 16       23           34
		//                                 |коммент|арий дальше
		const state = stateOf(article([text("первый абзац")], [text("коммент", [comment("1")]), text("арий дальше")]));
		const edited = state.apply(state.tr.insertText("!", 3));

		const applied = edited.apply(edited.tr.addMark(19, 27, link()));

		expect(rangeOf(applied.doc, "link")).toEqual({ from: 19, to: 27 });
		expect(rangeOf(applied.doc, "comment", "1")).toEqual({ from: 16, to: 27 });
	});
});
