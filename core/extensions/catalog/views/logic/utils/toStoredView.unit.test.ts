import toStoredView from "@ext/catalog/views/logic/utils/toStoredView";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";

const view = (groupBy?: string[]): CatalogView => ({ id: "v", name: "v", filters: [], properties: [], groupBy });

describe("toStoredView", () => {
	it("omits the default grouping so existing view files keep their shape", () => {
		expect(toStoredView(view(["hierarchy"]))).not.toHaveProperty("groupBy");
		expect(toStoredView(view([]))).not.toHaveProperty("groupBy");
		expect(toStoredView(view())).not.toHaveProperty("groupBy");
	});

	it("stores a property grouping without the hierarchy marker", () => {
		expect(toStoredView(view(["hierarchy", "status"])).groupBy).toEqual(["status"]);
	});

	it("keeps everything else untouched", () => {
		const source: CatalogView = {
			id: "v",
			name: "Draft",
			filters: [{ id: "status", value: ["draft"] }],
			properties: [{ id: "team", value: ["front"] }],
			options: { docportalVisible: true },
		};

		expect(toStoredView(source)).toEqual(source);
	});
});
