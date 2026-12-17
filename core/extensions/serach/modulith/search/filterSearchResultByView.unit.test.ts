import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import { filterSearchResultByView } from "./filterSearchResultByView";
import type { SearchResult, SearchResultItem } from "./ModulithSearchClient";

const view: CatalogView = {
	id: "enterprise",
	name: "Enterprise",
	properties: [],
	filters: [{ id: "distribution", value: ["cloud"] }],
};
const hit: SearchResultItem = { type: "paragraph", items: [{ type: "highlight", text: "f,kfrf" }] };
const tab = (value: string, items: SearchResultItem[] = [hit]): SearchResultItem => ({
	type: "block",
	title: [{ type: "text", text: value }],
	metadata: { type: "tab", properties: [{ id: "distribution", value: [value] }] },
	items,
});
const result = (items: SearchResultItem[]): SearchResult => ({
	article: {
		id: "a",
		title: "Login",
		metadata: {
			type: "article",
			wsPath: "/ws",
			lang: "none",
			catalogId: "docs",
			refPath: "docs/a.md",
			logicPath: "docs/a",
			properties: {},
		},
	},
	title: [{ type: "text", text: "Login" }],
	breadcrumbs: [],
	items,
});

test("removes hidden snippets while preserving visible and ordinary tab matches", () => {
	const original = result([tab("cloud"), tab("enterprise"), { type: "block", title: [], items: [hit] }]);
	const found = filterSearchResultByView(original, view);
	expect(found.items).toHaveLength(2);
	expect(original.items).toHaveLength(3);
	expect(filterSearchResultByView(original, undefined)).toBe(original);
});

test("removes a hidden outer tab together with its visible nested tab", () => {
	expect(filterSearchResultByView(result([tab("cloud", [tab("enterprise")])]), view)).toBeUndefined();
});

test("removes headings left empty by a hidden nested tab", () => {
	expect(
		filterSearchResultByView(
			result([{ type: "block", title: [{ type: "text", text: "Section" }], items: [tab("cloud")] }]),
			view,
		),
	).toBeUndefined();
});

test("preserves matching article and section titles after removing hidden text", () => {
	const titleMatch = result([tab("cloud")]);
	titleMatch.title = [{ type: "highlight", text: "Login" }];
	expect(filterSearchResultByView(titleMatch, view).items).toEqual([]);
	const heading = {
		type: "block" as const,
		title: [{ type: "highlight" as const, text: "Section" }],
		items: [tab("cloud")],
	};
	expect(filterSearchResultByView(result([heading]), view).items).toEqual([{ ...heading, items: [] }]);
});

test("does not keep a matching title of a hidden tab", () => {
	const hidden = tab("cloud");
	if (hidden.type === "block") hidden.title = [{ type: "highlight", text: "Cloud" }];
	expect(filterSearchResultByView(result([hidden]), view)).toBeUndefined();
});
