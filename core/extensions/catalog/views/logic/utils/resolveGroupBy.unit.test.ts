import { HIERARCHY_GROUPING, isHierarchyGrouping, resolveGroupBy } from "@ext/catalog/views/logic/utils/resolveGroupBy";
import { SystemProperties } from "@ext/properties/models";

describe("resolveGroupBy", () => {
	it("defaults to hierarchy when there is no groupBy", () => {
		expect(resolveGroupBy(undefined)).toEqual([SystemProperties.hierarchy]);
	});

	it("defaults to hierarchy for an empty array", () => {
		expect(resolveGroupBy([])).toEqual([SystemProperties.hierarchy]);
	});

	it("drops hierarchy when real properties are present", () => {
		expect(resolveGroupBy(["hierarchy", "status"])).toEqual(["status"]);
	});

	it("keeps the order the author chose", () => {
		expect(resolveGroupBy(["status", "team"])).toEqual(["status", "team"]);
	});
});

describe("isHierarchyGrouping", () => {
	it("reports the default grouping", () => {
		expect(isHierarchyGrouping(HIERARCHY_GROUPING)).toBe(true);
	});

	it("reports property grouping", () => {
		expect(isHierarchyGrouping(["status"])).toBe(false);
	});
});
