import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import shouldCollapse from "@ext/git/core/Diff/logic/shouldCollapse";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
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
const decide = (before: JSONContent[], after: JSONContent[], threshold?: number) =>
	compareDocuments(doc(before), doc(after), schema, OPTIONS).map((change) => ({
		type: change.type,
		collapse: shouldCollapse(change, threshold),
	}));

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

describe("shouldCollapse", () => {
	it("always collapses a deleted block", () => {
		expect(decide([DocCreator.p("Первый"), DocCreator.p("Второй")], [DocCreator.p("Первый")])).toEqual([
			{ type: "deleted", collapse: true },
		]);
	});

	it("keeps a small edit inline", () => {
		expect(
			decide(
				[DocCreator.p("Срок согласования составляет два рабочих дня")],
				[DocCreator.p("Срок согласования составляет три рабочих дня")],
			),
		).toEqual([{ type: "modified", collapse: false }]);
	});

	it("collapses the old version of a fully rewritten paragraph", () => {
		const result = decide(
			[DocCreator.p("Отдельного экрана настройки депо не предусмотрено вовсе")],
			[DocCreator.p("Депо теперь настраивается прямо на карте маршрутов")],
		);

		expect(result).toEqual([
			{ type: "deleted", collapse: true },
			{ type: "inserted", collapse: false },
		]);
	});

	it("collapses a paragraph that stayed one change but lost most of its words", () => {
		const result = decide(
			[DocCreator.p("Срок согласования заявки составляет два рабочих дня подряд")],
			[DocCreator.p("Срок согласования заявки увеличен до пяти календарных суток")],
		);

		expect(result.filter((c) => c.type === "modified").every((c) => c.collapse)).toBe(true);
	});

	it("never collapses an attribute change — there is no text behind it", () => {
		expect(decide([DocCreator.p("До"), image("a.png")], [DocCreator.p("До"), image("b.png")])).toEqual([
			{ type: "modified", collapse: false },
		]);
	});

	it("does not collapse an inserted block", () => {
		expect(decide([DocCreator.p("Первый")], [DocCreator.p("Первый"), DocCreator.p("Второй")])).toEqual([
			{ type: "inserted", collapse: false },
		]);
	});
});

describe("collapse threshold", () => {
	const rewritten = [
		DocCreator.p("Срок два дня. Отдельного экрана настройки депо не предусмотрено вовсе. Итог письмом."),
	];
	const rewrittenAfter = [
		DocCreator.p("Срок два дня. Депо теперь настраивается прямо на карте маршрутов. Итог письмом."),
	];

	it("threshold 1 never collapses a modified block", () => {
		expect(decide(rewritten, rewrittenAfter, 1)).toEqual([{ type: "modified", collapse: false }]);
	});

	it("threshold 0 collapses any modified block with a positive changed ratio", () => {
		expect(
			decide([DocCreator.p("Согласование занимает два дня")], [DocCreator.p("Согласование занимает три дня")], 0),
		).toEqual([{ type: "modified", collapse: true }]);
	});

	it("default threshold matches the built-in ratios", () => {
		expect(decide(rewritten, rewrittenAfter)).toEqual(decide(rewritten, rewrittenAfter, 0.5));
	});

	it("a zero measured ratio never collapses, whatever the threshold", () => {
		expect(decide([DocCreator.p("Срок — два дня")], [DocCreator.p("Срок: два дня")], 0)).toEqual([
			{ type: "modified", collapse: false },
		]);
		expect(decide([DocCreator.p("два дня срок")], [DocCreator.p("срок два дня")], 0.1)).toEqual([
			{ type: "modified", collapse: false },
		]);
	});

	it("punctuation that splits a sentence never collapses, even at 0.1", () => {
		expect(decide([DocCreator.p("Альфа Бета")], [DocCreator.p("Альфа. Бета.")], 0.1)).toEqual([
			{ type: "modified", collapse: false },
		]);
	});

	it("deleted blocks and a full rewrite stay collapsed at threshold 1", () => {
		expect(decide([DocCreator.p("Первый"), DocCreator.p("Второй")], [DocCreator.p("Первый")], 1)).toEqual([
			{ type: "deleted", collapse: true },
		]);
		expect(
			decide(
				[DocCreator.p("Отдельного экрана настройки депо не предусмотрено вовсе")],
				[DocCreator.p("Депо теперь настраивается прямо на карте маршрутов")],
				1,
			),
		).toEqual([
			{ type: "deleted", collapse: true },
			{ type: "inserted", collapse: false },
		]);
	});

	it("applies the same threshold to a table cell and a nested list item", () => {
		const cell = (text: string) => ({
			type: "table",
			content: [{ type: "tableRow", content: [{ type: "tableCell", content: [DocCreator.p(text)] }] }],
		});
		const item = (text: string) => DocCreator.bulletList(DocCreator.listItem(DocCreator.p(text)));
		const before = "Срок два дня. Отдельного экрана настройки депо не предусмотрено вовсе. Итог письмом.";
		const after = "Срок два дня. Депо теперь настраивается прямо на карте маршрутов. Итог письмом.";

		for (const wrap of [cell, item]) {
			const modified = (threshold: number) =>
				decide([wrap(before)], [wrap(after)], threshold).filter((change) => change.type === "modified");
			expect(modified(1).length).toBeGreaterThan(0);
			expect(modified(1).every((change) => !change.collapse)).toBe(true);
			expect(modified(0.1).some((change) => change.collapse)).toBe(true);
		}
	});
});
