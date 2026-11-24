import CommentsDiff from "@ext/git/core/Diff/logic/commentsDiff/CommentsDiff";
import collectComments from "@ext/git/core/Diff/logic/commentsDiff/collectComments";
import getCommentDiffLines from "@ext/git/core/Diff/logic/commentsDiff/getCommentDiffLines";
import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";

/** Expectations are copied verbatim from the old pipeline's characterization tests: do not adjust them to the output. */

const schema = getSchema();
const doc = (content: JSONContent[]) => Node.fromJSON(schema, { type: "doc", content });

const commented = (text: string, id: string) => ({
	type: "paragraph",
	content: [{ type: "text", text, marks: [{ type: "comment", attrs: { id } }] }],
});
const plain = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const image = (src: string, commentId?: string) => ({
	type: "image",
	attrs: { src, ...(commentId && { comment: { id: commentId } }) },
});
const drawio = (src: string, commentId?: string) => ({
	type: "drawio",
	attrs: { src, ...(commentId && { comment: { id: commentId } }) },
});
const listItem = (...content: JSONContent[]) => ({ type: "listItem", attrs: { isTaskItem: null }, content });
const bulletList = (...items: JSONContent[]) => ({ type: "bulletList", content: items });

const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const run = async (beforeContent: JSONContent[], afterContent: JSONContent[]) => {
	const before = doc(beforeContent);
	const after = doc(afterContent);

	const commentsDiff = await CommentsDiff.getDiff(collectComments(before), collectComments(after), () => false);
	const changes = compareDocuments(before, after, schema, OPTIONS);

	return getCommentDiffLines(commentsDiff, before, after, changes).map((line) => ({
		pos: line.pos,
		comments: line.comments.map((c) => `${c.type}:${c.id}`),
	}));
};

describe("comment diff lines on the new source", () => {
	it("comment on an untouched paragraph", async () => {
		const before = [plain("Первый"), commented("Второй", "c1")];
		const after = [plain("Первый"), commented("Второй", "c1")];

		expect(await run(before, after)).toEqual([]);
	});

	it("comment added to a paragraph", async () => {
		const before = [plain("Первый"), plain("Второй")];
		const after = [plain("Первый"), commented("Второй", "c1")];

		const lines = await run(before, after);
		expect(lines.map((l) => l.comments)).toEqual([["new:c1"]]);
	});

	it("comment removed from a paragraph", async () => {
		const before = [plain("Первый"), commented("Второй", "c1")];
		const after = [plain("Первый"), plain("Второй")];

		const lines = await run(before, after);
		expect(lines.map((l) => l.comments)).toEqual([["delete:c1"]]);
	});

	it("comment added inside a list item", async () => {
		const before = [plain("До"), bulletList(listItem(plain("Пункт")), listItem(plain("Второй")))];
		const after = [plain("До"), bulletList(listItem(commented("Пункт", "c1")), listItem(plain("Второй")))];

		expect(await run(before, after)).toEqual([{ pos: { from: 7, to: 11 }, comments: ["new:c1"] }]);
	});

	it("comment added inside a table cell", async () => {
		const cell = (content: JSONContent) => ({
			type: "tableCell",
			attrs: { colspan: 1, rowspan: 1, colwidth: null },
			content: [content],
		});
		const table = (inner: JSONContent) => ({
			type: "table",
			content: [{ type: "tableRow", content: [cell(inner), cell(plain("Значение"))] }],
		});

		const lines = await run([plain("До"), table(plain("Срок"))], [plain("До"), table(commented("Срок", "c1"))]);

		expect(lines).toEqual([{ pos: { from: 8, to: 11 }, comments: ["new:c1"] }]);
	});

	it("comment added to a moved paragraph", async () => {
		const before = [plain("Альфа"), plain("Бета"), plain("Гамма")];
		const after = [plain("Бета"), plain("Гамма"), commented("Альфа", "c1")];

		expect(await run(before, after)).toEqual([{ pos: { from: 14, to: 18 }, comments: ["new:c1"] }]);
	});

	it("comment on a deleted paragraph", async () => {
		const before = [plain("Первый"), commented("Второй", "c1")];
		const after = [plain("Первый")];

		const lines = await run(before, after);
		expect(lines).toEqual([]);
	});

	it("two comments on one paragraph", async () => {
		const before = [plain("Первый")];
		const after = [
			{
				type: "paragraph",
				content: [
					{ type: "text", text: "Первый", marks: [{ type: "comment", attrs: { id: "c1" } }] },
					{ type: "text", text: " и второй", marks: [{ type: "comment", attrs: { id: "c2" } }] },
				],
			},
		];

		const lines = await run(before, after);
		expect(lines.length).toBe(1);
		expect(lines[0].comments.sort()).toEqual(["new:c1", "new:c2"]);
	});

	it("comment added to an image", async () => {
		const before = [plain("Первый"), image("./a.png")];
		const after = [plain("Первый"), image("./a.png", "c1")];

		expect(await run(before, after)).toEqual([{ pos: { from: 8, to: 8 }, comments: ["new:c1"] }]);
	});

	it("comment added to a diagram inside a list item", async () => {
		const before = [plain("До"), bulletList(listItem(plain("Пункт"), drawio("./a.svg")))];
		const after = [plain("До"), bulletList(listItem(plain("Пункт"), drawio("./a.svg", "c1")))];

		expect(await run(before, after)).toEqual([{ pos: { from: 13, to: 13 }, comments: ["new:c1"] }]);
	});

	it("comment removed from an image", async () => {
		const before = [plain("Первый"), image("./a.png", "c1")];
		const after = [plain("Первый"), image("./a.png")];

		expect(await run(before, after)).toEqual([{ pos: { from: 8, to: 8 }, comments: ["delete:c1"] }]);
	});
});
