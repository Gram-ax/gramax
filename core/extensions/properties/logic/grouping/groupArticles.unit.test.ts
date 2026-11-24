import groupArticles from "@ext/properties/logic/grouping/groupArticles";
import { type Property, PropertyTypes } from "@ext/properties/models";

const prop = (id: string, type: PropertyTypes, values?: string[]): Property =>
	({ id, name: id, type, style: "blue", values }) as Property;

const article = (itemPath: string, properties: { id: string; value?: string[] }[]) => ({
	itemPath,
	properties,
});

describe("groupArticles", () => {
	it("keeps the raw value as the group key for a date property", () => {
		const props = new Map([["due", prop("due", PropertyTypes.date)]]);
		const groups = groupArticles([article("a.md", [{ id: "due", value: ["2026-09-22"] }])], ["due"], props);

		expect(groups[0].group).toEqual(["2026-09-22"]);
		expect(groups[0].groupBy).toBe("due");
	});

	it("keeps yes/none as the raw key for a flag property", () => {
		const props = new Map([["done", prop("done", PropertyTypes.flag)]]);
		const groups = groupArticles(
			[article("a.md", [{ id: "done", value: [] }]), article("b.md", [])],
			["done"],
			props,
		);

		expect(groups.map((g) => g.group[0]).sort()).toEqual(["none", "yes"]);
	});

	it("puts a multi-value article into every group it belongs to", () => {
		const props = new Map([["team", prop("team", PropertyTypes.many, ["front", "back"])]]);
		const groups = groupArticles([article("a.md", [{ id: "team", value: ["front", "back"] }])], ["team"], props);

		expect(groups.map((g) => g.group[0])).toEqual(["front", "back"]);
		expect(groups[0].subgroups[0].articles).toHaveLength(1);
		expect(groups[1].subgroups[0].articles).toHaveLength(1);
	});

	it("gives each occurrence of a multi-value article only its own value", () => {
		const props = new Map([["team", prop("team", PropertyTypes.many, ["front", "back"])]]);
		const groups = groupArticles([article("a.md", [{ id: "team", value: ["front", "back"] }])], ["team"], props);

		expect(groups[0].groupValues).toEqual(["front"]);
		expect(groups[1].groupValues).toEqual(["back"]);
	});

	it("puts articles without the property into a null bucket, distinct from the literal 'ungrouped'", () => {
		const props = new Map([["status", prop("status", PropertyTypes.enum, ["ungrouped"])]]);
		const groups = groupArticles(
			[article("a.md", []), article("b.md", [{ id: "status", value: ["ungrouped"] }])],
			["status"],
			props,
		);

		expect(groups.map((g) => g.group[0])).toContain(null);
		expect(groups.map((g) => g.group[0])).toContain("ungrouped");
		expect(groups).toHaveLength(2);
	});

	it("returns a single bucket when no article carries the property", () => {
		const props = new Map([["status", prop("status", PropertyTypes.enum)]]);
		const groups = groupArticles([article("a.md", []), article("b.md", [])], ["status"], props);

		expect(groups).toHaveLength(1);
		expect(groups[0].group).toEqual([null]);
		expect(groups[0].subgroups[0].articles).toHaveLength(2);
	});

	it("orders groups by the property's declared values and puts the empty bucket last", () => {
		const props = new Map([["status", prop("status", PropertyTypes.enum, ["draft", "wip", "done"])]]);
		const groups = groupArticles(
			[
				article("a.md", [{ id: "status", value: ["done"] }]),
				article("b.md", []),
				article("c.md", [{ id: "status", value: ["draft"] }]),
			],
			["status"],
			props,
		);

		expect(groups.map((g) => g.group[0])).toEqual(["draft", "done", null]);
	});

	it("prefers an explicit value order over the property's declared values", () => {
		const props = new Map([["status", prop("status", PropertyTypes.enum, ["draft", "wip", "done"])]]);
		const groups = groupArticles(
			[
				article("a.md", [{ id: "status", value: ["draft"] }]),
				article("b.md", [{ id: "status", value: ["done"] }]),
			],
			["status"],
			props,
			{ valueOrder: { status: ["done", "draft", "wip"] } },
		);

		expect(groups.map((g) => g.group[0])).toEqual(["done", "draft"]);
	});

	it("falls back to the declared values when the explicit order is missing", () => {
		const props = new Map([["status", prop("status", PropertyTypes.enum, ["draft", "done"])]]);
		const groups = groupArticles(
			[
				article("a.md", [{ id: "status", value: ["done"] }]),
				article("b.md", [{ id: "status", value: ["draft"] }]),
			],
			["status"],
			props,
			{ valueOrder: { status: undefined } },
		);

		expect(groups.map((g) => g.group[0])).toEqual(["draft", "done"]);
	});

	it("nests levels in the order of groupBy", () => {
		const props = new Map([
			["status", prop("status", PropertyTypes.enum, ["wip"])],
			["team", prop("team", PropertyTypes.enum, ["front"])],
		]);
		const groups = groupArticles(
			[
				article("a.md", [
					{ id: "status", value: ["wip"] },
					{ id: "team", value: ["front"] },
				]),
			],
			["status", "team"],
			props,
		);

		expect(groups[0].group).toEqual(["wip"]);
		expect(groups[0].groupBy).toBe("status");
		expect(groups[0].subgroups[0].group).toEqual(["front"]);
		expect(groups[0].subgroups[0].groupBy).toBe("team");
	});

	it("skips a level whose property is missing from the catalog", () => {
		const props = new Map([["status", prop("status", PropertyTypes.enum, ["wip"])]]);
		const groups = groupArticles([article("a.md", [{ id: "status", value: ["wip"] }])], ["gone", "status"], props);

		expect(groups[0].group).toEqual(["wip"]);
		expect(groups[0].groupBy).toBe("status");
	});

	it("gives the empty bucket an empty value list", () => {
		const props = new Map([["team", prop("team", PropertyTypes.many, ["front"])]]);
		const groups = groupArticles([article("a.md", [])], ["team"], props);

		expect(groups[0].group).toEqual([null]);
		expect(groups[0].groupValues).toEqual([]);
	});
});
