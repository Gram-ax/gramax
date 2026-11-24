import { findArticleBreadcrumb } from "@ext/healthcheck/logic/findArticleBreadcrumb";
import type { ItemLink } from "@ext/navigation/NavigationLinks";

jest.mock("@core/RouterPath/RouterPathProvider", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { getLogicPath: (pathname: string) => pathname },
}));

const nav = [
	{ title: "FAQ", pathname: "cat/faq" },
	{
		title: "Карты",
		pathname: "cat/cards",
		items: [
			{
				title: "Тарифы",
				pathname: "cat/cards/tariffs",
				items: [{ title: "Лимиты", pathname: "cat/cards/tariffs/limits" }],
			},
		],
	},
	{ title: "Карты 2", pathname: "cat/cards-2", items: [{ title: "Выпуск", pathname: "cat/cards-2/issue" }] },
] as unknown as ItemLink[];

describe("findArticleBreadcrumb", () => {
	test("names every section an article sits in, outermost first", () => {
		expect(findArticleBreadcrumb(nav, "cat/cards/tariffs/limits")).toEqual(["Карты", "Тарифы"]);
	});

	test("an article at the catalog's root has no sections", () => {
		expect(findArticleBreadcrumb(nav, "cat/faq")).toEqual([]);
	});

	test("a section whose path is a prefix of another's name is not taken for its parent", () => {
		expect(findArticleBreadcrumb(nav, "cat/cards-2/issue")).toEqual(["Карты 2"]);
	});

	test("an article the navigation does not list has no breadcrumb", () => {
		expect(findArticleBreadcrumb(nav, "cat/missing")).toBeNull();
	});
});
