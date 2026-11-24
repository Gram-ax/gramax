import t from "@ext/localization/locale/translate";
import getGroupTitle from "@ext/properties/logic/grouping/getGroupTitle";
import { type Property, PropertyTypes } from "@ext/properties/models";

const props = new Map<string, Property>([
	["due", { id: "due", name: "due", type: PropertyTypes.date } as Property],
	["done", { id: "done", name: "done", type: PropertyTypes.flag } as Property],
]);

describe("getGroupTitle", () => {
	it("formats a raw date key for display", () => {
		const title = getGroupTitle({ group: ["2026-09-22"], groupBy: "due", articles: [] }, props);
		expect(title).toBe(new Date("2026-09-22").toLocaleDateString());
	});

	it("formats a raw flag key for display", () => {
		expect(getGroupTitle({ group: ["yes"], groupBy: "done", articles: [] }, props)).toBe(t("yes"));
		expect(getGroupTitle({ group: ["none"], groupBy: "done", articles: [] }, props)).toBe(t("no"));
	});

	it("falls back to the empty-bucket label", () => {
		expect(getGroupTitle({ group: [null], groupBy: "due", articles: [] }, props)).toBe(t("properties.empty"));
	});

	it("returns the raw key when the property is gone from the catalog", () => {
		expect(getGroupTitle({ group: ["wip"], groupBy: "gone", articles: [] }, props)).toBe("wip");
	});
});
