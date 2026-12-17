import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import type { JSONContent } from "@tiptap/core";
import filterTabsByView from "./filterTabsByView";

const tab = (attrs: Record<string, unknown>): JSONContent => ({ type: "tab", attrs, content: [] });

test("filters a returned tabs tree without mutating cached content", () => {
	const cached: JSONContent = {
		type: "tabs",
		attrs: {},
		content: [
			tab({ idx: 0, name: "Enterprise", property: [{ id: "distribution", value: ["enterprise"] }] }),
			tab({ idx: 1, name: "Open source", property: [{ id: "distribution", value: ["open-source"] }] }),
		],
	};
	const view: CatalogView = {
		id: "open-source",
		name: "Open source",
		filters: [{ id: "distribution", value: ["enterprise"] }],
		properties: [],
	};

	const result = filterTabsByView(cached, view) as JSONContent[];

	expect(result).toHaveLength(1);
	expect(result[0].type).toBe("tab");
	expect(result[0].attrs).toMatchObject({ idx: 0, name: "Open source" });
	expect(cached.content).toHaveLength(2);
});

test("hides the tabs a view filters out, inside an article", () => {
	const article: JSONContent = {
		type: "article",
		content: [
			{
				type: "tabs",
				attrs: {},
				content: [
					tab({ name: "Enterprise", property: [{ id: "distribution", value: ["enterprise"] }] }),
					tab({ name: "Open source", property: [{ id: "distribution", value: ["open-source"] }] }),
					tab({ name: "Cloud", property: [{ id: "distribution", value: ["cloud"] }] }),
				],
			},
		],
	};
	const view: CatalogView = {
		id: "self-hosted",
		name: "Self-hosted",
		filters: [{ id: "distribution", value: ["cloud"] }],
		properties: [],
	};

	const tabs = (filterTabsByView(article, view) as JSONContent).content[0];

	expect(tabs.content.map((child) => child.attrs.name)).toEqual(["Enterprise", "Open source"]);
	expect(tabs.attrs.childAttrs).toHaveLength(2);
});
