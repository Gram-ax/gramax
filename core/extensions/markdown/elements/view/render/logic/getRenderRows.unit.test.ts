import getRenderRows from "@ext/markdown/elements/view/render/logic/getRenderRows";
import { type Property, PropertyTypes, type ViewRenderGroup } from "@ext/properties/models";

describe("GetRenderRows", () => {
	test("many", () => {
		const data = {
			group: ["analysis"],
			subgroups: [
				{
					group: ["AM"],
					subgroups: [
						{
							group: ["SF"],
							subgroups: [{ group: null, articles: [{ title: "Образ браузерной версии" }] }],
						},
					],
				},
				{
					group: ["AL"],
					subgroups: [
						{
							group: ["SY"],
							subgroups: [{ group: null, articles: [{ title: "Проверка наличия лицензии" }] }],
						},
					],
				},
				{
					group: ["EP"],
					subgroups: [
						{
							group: ["SF"],
							articles: [],
							subgroups: [{ group: null, articles: [{ title: "Комментарии на сайт" }] }],
						},
					],
				},
			],
		} as ViewRenderGroup;

		const result = getRenderRows(data, [], new Map(), 3);
		expect(result).toStrictEqual([
			[
				{ name: "analysis", rowSpan: 3, column: 0 },
				{ name: "AM", rowSpan: 1, column: 1 },
				{ name: "SF", rowSpan: 1, column: 2 },
				{ article: { title: "Образ браузерной версии" }, column: 3 },
			],
			[
				{ name: "AL", rowSpan: 1, column: 1 },
				{ name: "SY", rowSpan: 1, column: 2 },
				{ article: { title: "Проверка наличия лицензии" }, column: 3 },
			],
			[
				{ name: "EP", rowSpan: 1, column: 1 },
				{ name: "SF", rowSpan: 1, column: 2 },
				{ article: { title: "Комментарии на сайт" }, column: 3 },
			],
		]);
	});

	test("finds a selected property by id when its name differs", () => {
		const editor = { id: "kR7mQ", name: "Редактировал", type: PropertyTypes.enum } as Property;
		const data = {
			group: null,
			articles: [{ title: "Статья", itemPath: "article.md", otherProps: [{ ...editor, value: ["Иванов"] }] }],
		} as ViewRenderGroup;

		const [[, cell]] = getRenderRows(data, [editor.id], new Map([[editor.id, editor]]), 0);
		expect(cell).toMatchObject({ name: "Иванов", itemPath: "article.md", column: 1 });
	});
});
