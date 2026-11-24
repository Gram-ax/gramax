import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import filterTabsByView from "./filterTabsByView";

test("filters a returned tabs tree without mutating cached content", () => {
	const cached = new Tag("tabs", {}, [
		new Tag("tab", { idx: 0, name: "Enterprise", property: [{ id: "distribution", value: ["enterprise"] }] }),
		new Tag("tab", { idx: 1, name: "Open source", property: [{ id: "distribution", value: ["open-source"] }] }),
	]);
	const view: CatalogView = {
		id: "open-source",
		name: "Open source",
		filters: [{ id: "distribution", value: ["enterprise"] }],
		properties: [],
	};

	const result = filterTabsByView(cached, view) as Tag[];

	expect(result).toHaveLength(1);
	expect(result[0].name).toBe("tab");
	expect(result[0].attributes).toMatchObject({ idx: 0, name: "Open source" });
	expect(cached.children).toHaveLength(2);
});
