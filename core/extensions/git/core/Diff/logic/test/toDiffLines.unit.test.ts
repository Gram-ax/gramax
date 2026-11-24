import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import toDiffLines from "@ext/git/core/Diff/logic/toDiffLines";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";

const schema = getSchema();
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const doc = (content: JSONContent[]) => Node.fromJSON(schema, { type: "doc", content });
const lines = (beforeContent: JSONContent[], afterContent: JSONContent[]) => {
	const before = doc(beforeContent);
	const after = doc(afterContent);
	return toDiffLines(compareDocuments(before, after, schema, OPTIONS));
};

const image = (src: string) => ({
	type: "image",
	attrs: {
		src,
		alt: null,
		crop: null,
		title: null,
		objects: [],
		width: null,
		height: null,
		renderSrc: null,
		comment: { id: null },
		float: null,
		scale: null,
	},
});

describe("toDiffLines", () => {
	it("does not put a stripe on a deletion — it is shown in the text instead", () => {
		expect(lines([DocCreator.p("Первый"), DocCreator.p("Второй")], [DocCreator.p("Первый")])).toEqual([]);
	});

	it("marks an inserted block", () => {
		const result = lines([DocCreator.p("Первый")], [DocCreator.p("Первый"), DocCreator.p("Второй")]);

		expect(result.map((l) => l.type)).toEqual(["added"]);
	});

	it("marks an edited block as modified and keeps the old content for preview", () => {
		const result = lines([DocCreator.p("Согласование два дня")], [DocCreator.p("Согласование три дня")]);

		expect(result.map((l) => l.type)).toEqual(["modified"]);
		expect(JSON.stringify(result[0])).toContain("Согласование два дня");
	});

	it("shows an edited list item inside its own list", () => {
		const list = (type: string, second: string) => ({
			type,
			content: [
				{ type: "listItem", content: [DocCreator.p("Первый пункт")] },
				{ type: "listItem", content: [DocCreator.p(second)] },
			],
		});
		for (const type of ["bulletList", "orderedList"]) {
			const before = doc([list(type, "Второй пункт")]);
			const after = doc([list(type, "Второй пункт изменен")]);
			const result = toDiffLines(compareDocuments(before, after, schema, OPTIONS), { before, after });
			const item = result.find((l) => l.type === "modified");
			expect(item?.type === "modified" && item.oldContent?.content[0].type).toBe(type);
			expect(item?.type === "modified" && item.newContent?.content[0].type).toBe(type);
		}
	});

	it("leaves an unedited moved block without a bar", () => {
		const before = [DocCreator.p("Альфа"), DocCreator.p("Бета"), DocCreator.p("Гамма")];
		const after = [DocCreator.p("Гамма"), DocCreator.p("Альфа"), DocCreator.p("Бета")];

		expect(lines(before, after)).toEqual([]);
	});

	it("marks a replaced image — the engine itself does not see it", () => {
		const result = lines([DocCreator.p("До"), image("a.png")], [DocCreator.p("До"), image("b.png")]);

		expect(result.map((l) => l.type)).toEqual(["modified"]);
	});

	it("marks a change inside a table cell", () => {
		const cell = (text: string) => ({
			type: "tableCell",
			attrs: { colspan: 1, rowspan: 1, colwidth: null },
			content: [DocCreator.p(text)],
		});
		const table = (text: string) => ({
			type: "table",
			content: [{ type: "tableRow", content: [cell(text), cell("Значение")] }],
		});

		expect(lines([table("два дня")], [table("три дня")]).map((l) => l.type)).toEqual(["modified"]);
	});

	it("wraps a table row into a table for the previous-version window", () => {
		const cell = (text: string) => ({
			type: "tableCell",
			attrs: { colspan: 1, rowspan: 1, colwidth: null },
			content: [DocCreator.p(text)],
		});
		const table = (text: string) => ({
			type: "table",
			content: [{ type: "tableRow", content: [cell(text), cell("Значение")] }],
		});

		const [line] = lines([table("два дня")], [table("три дня")]);
		expect(line.type).toBe("modified");
		if (line.type !== "modified") return;
		expect(line.oldContent?.content?.[0]?.type).toBe("table");
		expect(line.oldContent?.content?.[0]?.content?.[0]?.type).toBe("tableRow");
		expect(line.newContent?.content?.[0]?.type).toBe("table");
	});

	it("reports nothing for identical documents", () => {
		const same = [DocCreator.p("Первый"), DocCreator.p("Второй")];

		expect(lines(same, same)).toEqual([]);
	});
});
