import { getResourceId } from "./getResourceId";

describe("getResourceId", () => {
	test("strips source prefix and returns group/catalog", () => {
		expect(getResourceId("gitlab.example.com/ics/docs", "gitlab.example.com", "docs")).toEqual("ics/docs");
	});

	test("cuts trailing path after the catalog segment", () => {
		expect(getResourceId("gitlab.example.com/ics/docs/-/tree/main", "gitlab.example.com", "docs")).toEqual(
			"ics/docs",
		);
	});

	test("keeps nested groups before the catalog", () => {
		expect(getResourceId("gitlab.example.com/group/subgroup/docs", "gitlab.example.com", "docs")).toEqual(
			"group/subgroup/docs",
		);
	});

	test("decodes nested groups from editor pathname", () => {
		expect(getResourceId("gitlab.example.com/group%2Fsubgroup/docs/main/-", "gitlab.example.com", "docs")).toEqual(
			"group/subgroup/docs",
		);
	});

	test("uses path as is when it has no source prefix", () => {
		expect(getResourceId("ics/docs", "gitlab.example.com", "docs")).toEqual("ics/docs");
	});

	test("returns path without source when catalog segment is absent", () => {
		expect(getResourceId("gitlab.example.com/ics/other", "gitlab.example.com", "docs")).toEqual("ics/other");
	});

	test("ignores empty segments from duplicate and trailing slashes", () => {
		expect(getResourceId("gitlab.example.com/ics//docs/", "gitlab.example.com", "docs")).toEqual("ics/docs");
	});

	test("cuts at the first occurrence when a group is named like the catalog", () => {
		expect(getResourceId("gitlab.example.com/docs/docs", "gitlab.example.com", "docs")).toEqual("docs");
	});
});
