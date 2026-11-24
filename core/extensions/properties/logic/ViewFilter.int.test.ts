import getApplication from "@app/node/app";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import ViewFilter, { type OrderValue } from "@ext/properties/logic/ViewFilter";
import type { PropertyValue } from "@ext/properties/models";

const getCatalogData = async () => {
	const app = await getApplication();

	const workspace = app.wm.current();
	const propertiesTestCatalog = await workspace.getContextlessCatalog("PropertyCatalog");
	const allArticles = propertiesTestCatalog.getItems() as Article[];
	const curArticle = allArticles[0];
	return {
		propertiesTestCatalog,
		allArticles,
		curArticle,
	};
};

const getResult = async (
	defs: PropertyValue[],
	sortBy: OrderValue[],
	groupBy: string[],
	select: string[],
	allArticles: Article[],
	propertiesTestCatalog: Catalog,
	curArticle: Article,
) =>
	new ViewFilter(
		defs,
		sortBy,
		groupBy,
		select,
		allArticles,
		curArticle,
		propertiesTestCatalog,
		null,
		null,
		null,
		null,
		null,
	).getFilteredArticles();

describe("ViewFilter фильтрует по свойствам", () => {
	test("article", async () => {
		const { propertiesTestCatalog, allArticles, curArticle } = await getCatalogData();

		const defs = [{ id: "Assignee", value: ["EZ", "SF"] }];
		const sortBy = [{ id: "Important", value: [] }];
		const groupBy = ["PO"];
		const select = ["Assignee", "PO", "Important"];

		const result = await getResult(defs, sortBy, groupBy, select, allArticles, propertiesTestCatalog, curArticle);
		expect(result).toStrictEqual([
			{
				articles: [],
				group: ["AM"],
				groupBy: "PO",
				subgroups: [
					{
						articles: [
							{
								itemPath: "PropertyCatalog/aaa.md",
								linkPath: "/PropertyCatalog/aaa",
								otherProps: [
									{
										id: "Important",
										name: "Important",
										style: "green",
										type: "Flag",
										values: null,
									},
									{
										id: "Assignee",
										name: "Assignee",
										style: "purple",
										type: "Enum",
										value: ["NV"],
										values: ["EZ", "NV", "SF", "SY"],
									},
									{
										id: "PO",
										name: "PO",
										style: "blue",
										type: "Enum",
										value: ["AM"],
										values: ["AL", "AM", "EP"],
									},
								],
								resourcePath: "./aaa.md",
								title: "aaaa",
							},
						],
						group: null,
						groupBy: undefined,
					},
				],
			},
		]);
	});
});
