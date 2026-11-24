import { HIERARCHY_GROUPING } from "@ext/catalog/views/logic/utils/resolveGroupBy";
import toggleGrouping from "@ext/catalog/views/logic/utils/toggleGrouping";

describe("toggleGrouping", () => {
	it("replaces the default grouping with the property the author picked", () => {
		expect(toggleGrouping(HIERARCHY_GROUPING, "status")).toEqual(["status"]);
	});

	it("appends a second level in the order it was picked", () => {
		expect(toggleGrouping(["status"], "team")).toEqual(["status", "team"]);
	});

	it("removes a level that was picked again", () => {
		expect(toggleGrouping(["status", "team"], "status")).toEqual(["team"]);
	});

	it("falls back to the default grouping when the last level is removed", () => {
		expect(toggleGrouping(["status"], "status")).toEqual(HIERARCHY_GROUPING);
	});

	it("drops every property when the default grouping is picked", () => {
		expect(toggleGrouping(["status", "team"], "hierarchy")).toEqual(HIERARCHY_GROUPING);
	});

	it("keeps the default grouping when it is picked again", () => {
		expect(toggleGrouping(HIERARCHY_GROUPING, "hierarchy")).toEqual(HIERARCHY_GROUPING);
	});
});
