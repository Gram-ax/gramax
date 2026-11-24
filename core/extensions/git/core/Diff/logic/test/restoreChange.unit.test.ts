import { IGNORED_MARKS } from "@ext/git/core/Diff/logic/canonicalChanges";
import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import { restoreDeleted, restoreInserted, restoreModified } from "@ext/git/core/Diff/logic/restoreChange";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import toDiffLines from "@ext/git/core/Diff/logic/toDiffLines";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";
import { EditorState } from "prosemirror-state";

const schema = getSchema();
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const doc = (content: JSONContent[]) => Node.fromJSON(schema, { type: "doc", content });
const bullets = (...items: string[]): JSONContent => ({
	type: "bulletList",
	content: items.map((text) => ({ type: "listItem", content: [DocCreator.p(text)] })),
});

const compare = (beforeContent: JSONContent[], afterContent: JSONContent[]) => {
	const before = doc(beforeContent);
	const after = doc(afterContent);
	return {
		before,
		state: EditorState.create({ schema, doc: after }),
		changes: compareDocuments(before, after, schema, OPTIONS),
	};
};

describe("restoreModified", () => {
	it("puts back the previous version of an edited list item", () => {
		const { before, state, changes } = compare(
			[bullets("Первый пункт", "Второй пункт списка")],
			[bullets("Первый пункт", "Второй пункт списка изменен")],
		);
		const [line] = toDiffLines(changes).filter((item) => item.type === "modified");
		expect(line?.type === "modified" && line.oldNode?.type.name).toBe("listItem");
		if (line?.type !== "modified" || !line.oldNode) return;

		const tr = restoreModified(state, line.pos, line.oldNode);
		expect(tr?.doc.eq(before)).toBe(true);
	});

	it("puts back an edited paragraph", () => {
		const { before, state, changes } = compare(
			[DocCreator.p("Вступление"), DocCreator.p("Старый текст абзаца")],
			[DocCreator.p("Вступление"), DocCreator.p("Новый текст абзаца")],
		);
		const [line] = toDiffLines(changes);
		if (line?.type !== "modified" || !line.oldNode) throw new Error("expected a modified line");

		expect(restoreModified(state, line.pos, line.oldNode)?.doc.eq(before)).toBe(true);
	});

	it("refuses a range that no longer holds the edited node", () => {
		const { state, changes } = compare([DocCreator.p("Старый текст")], [DocCreator.p("Новый текст")]);
		const [line] = toDiffLines(changes);
		if (line?.type !== "modified" || !line.oldNode) throw new Error("expected a modified line");

		expect(restoreModified(state, { from: line.pos.from, to: line.pos.to + 3 }, line.oldNode)).toBeNull();
	});
});

describe("restoreDeleted", () => {
	it("puts a deleted paragraph back where it was", () => {
		const { before, state, changes } = compare(
			[DocCreator.p("Первый"), DocCreator.p("Удаленный абзац"), DocCreator.p("Третий")],
			[DocCreator.p("Первый"), DocCreator.p("Третий")],
		);
		const deleted = changes.filter((change) => change.type === "deleted");
		expect(deleted).toHaveLength(1);

		const tr = restoreDeleted(state, deleted[0].from, [deleted[0].nodeA as Node]);
		expect(tr?.doc.eq(before)).toBe(true);
	});

	it("puts a deleted list item back into its list", () => {
		const { before, state, changes } = compare(
			[bullets("Первый пункт", "Удаленный пункт", "Третий пункт")],
			[bullets("Первый пункт", "Третий пункт")],
		);
		const deleted = changes.filter((change) => change.type === "deleted");
		expect(deleted).toHaveLength(1);

		const tr = restoreDeleted(state, deleted[0].from, [deleted[0].nodeA as Node]);
		expect(tr?.doc.eq(before)).toBe(true);
	});
});

describe("restoreInserted", () => {
	it("removes an added paragraph", () => {
		const { before, state, changes } = compare(
			[DocCreator.p("Вступление"), DocCreator.p("Заключение")],
			[DocCreator.p("Вступление"), DocCreator.p("Новый абзац целиком"), DocCreator.p("Заключение")],
		);
		const [line] = toDiffLines(changes).filter((item) => item.type === "added");
		if (!line) throw new Error("expected an added line");

		expect(restoreInserted(state, line.pos)?.doc.eq(before)).toBe(true);
	});

	it("removes an added list item", () => {
		const { before, state, changes } = compare(
			[bullets("Первый пункт", "Третий пункт")],
			[bullets("Первый пункт", "Совсем другой пункт", "Третий пункт")],
		);
		const [line] = toDiffLines(changes).filter((item) => item.type === "added");
		if (!line) throw new Error("expected an added line");

		expect(restoreInserted(state, line.pos)?.doc.eq(before)).toBe(true);
	});
});

describe("list nesting change", () => {
	const ordered = (...items: JSONContent[][]): JSONContent => ({
		type: "orderedList",
		content: items.map((content) => ({ type: "listItem", content })),
	});
	const first = DocCreator.p("На главной странице поиск работает только по корневому каталогу.");
	const second = DocCreator.p("Внутри каталога поиск ограничен текущим каталогом, выбор по всем скрыт.");

	it("shows an indented item as one change that cannot be rolled back over the nested text", () => {
		const { state, changes } = compare(
			[ordered([DocCreator.p("Один")], [first], [second])],
			[ordered([DocCreator.p("Один")], [first, ordered([second])])],
		);
		const lines = toDiffLines(changes);
		expect(lines.map((line) => line.type)).toEqual(["modified"]);
		const [line] = lines;
		if (line.type !== "modified" || !line.oldNode) throw new Error("expected a modified line");
		expect(restoreModified(state, line.pos, line.oldNode)).toBeNull();
	});
});

describe("comment marks", () => {
	const commented = (text: string, word: string): JSONContent => ({
		type: "paragraph",
		content: [
			{ type: "text", text: text.replace(word, "") },
			{ type: "text", text: word, marks: [{ type: "comment", attrs: { id: "c1" } }] },
		],
	});

	it("are not a content change", () => {
		const before = doc([DocCreator.p("Tasks, epics, release")]);
		const after = doc([commented("Tasks, epics, release", "release")]);
		expect(compareDocuments(before, after, schema, { ...OPTIONS, ignoreMarks: IGNORED_MARKS })).toEqual([]);
	});
});
