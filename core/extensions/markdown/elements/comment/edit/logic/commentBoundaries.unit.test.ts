import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { findCommentRepairs, INLINE_OBJECT_MARKS } from "@ext/markdown/elements/comment/edit/logic/commentBoundaries";
import { type Mark, type Node, Schema } from "@tiptap/pm/model";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "inline*", group: "block", toDOM: () => ["p", 0] },
		text: { group: "inline" },
	},
	marks: {
		comment: { attrs: { id: {} } },
		link: { attrs: { href: { default: "u" } } },
	},
});

const commentType = schema.marks.comment;

const comment = (id: string) => commentType.create({ id });
const link = () => schema.marks.link.create({ href: "u" });
const text = (content: string, marks: Mark[] = []) => schema.text(content, marks);
const article = (...paragraphs: Node[][]) =>
	schema.node(
		"doc",
		null,
		paragraphs.map((pieces) => schema.node("paragraph", null, pieces)),
	);

describe("the search reports every comment that cuts an inline object", () => {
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

	test("a comment over half a link is reported with the range grown to the link's edge", () => {
		const repairs = findCommentRepairs(brokenFarAway(), commentType);

		expect(repairs).toHaveLength(1);
		expect(repairs[0]).toMatchObject({ from: 15, to: 31 });
		expect(repairs[0].mark.attrs.id).toBe("1");
	});

	test("a range keeps the search inside the blocks it covers", () => {
		expect(findCommentRepairs(brokenFarAway(), commentType, { from: 1, to: 5 })).toEqual([]);
	});

	test("a comment whose growth would run into another comment is left alone", () => {
		//             1           13   16            30
		//             |хвост одного| и |голова другого|
		//             |            link              |
		const doc = article([
			text("хвост одного", [comment("1"), link()]),
			text(" и ", [link()]),
			text("голова другого", [comment("2"), link()]),
		]);

		expect(findCommentRepairs(doc, commentType)).toEqual([]);
	});
});

/**
 * The marks a comment must not cut are named, not taken from the schema — they belong to other
 * extensions. Rename one of them and the search quietly stops seeing it: the comment would keep
 * cutting the link and nothing would fail. This is the only place the list meets the schema.
 */
describe("every mark a comment must not cut exists in the real schema", () => {
	const marks = Object.keys(getSchema().marks);

	INLINE_OBJECT_MARKS.forEach((name) => {
		test(`${name} is a mark of the real schema`, () => {
			expect(marks).toContain(name);
		});
	});
});
