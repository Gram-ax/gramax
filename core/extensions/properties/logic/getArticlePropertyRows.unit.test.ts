import { type Property, PropertyTypes } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { getArticlePropertyRows } from "./getArticlePropertyRows";

const property = (id: string, type = PropertyTypes.text): Property => ({
	id,
	name: id,
	type,
	style: PropertyColor.blue,
});

describe("getArticlePropertyRows", () => {
	it("uses catalog order and keeps properties that have no article value", () => {
		const first = property("first");
		const flag = property("flag", PropertyTypes.flag);
		const articleProperties = [{ ...flag }, { ...first, value: ["value"] }];

		const rows = getArticlePropertyRows([first, flag, property("empty")], articleProperties);

		expect(rows.map(({ property }) => property.id)).toEqual(["first", "flag", "empty"]);
		expect(rows.map(({ isAssigned }) => isAssigned)).toEqual([true, true, false]);
		expect(rows[0].property.value).toEqual(["value"]);
		expect(rows[2].property.value).toBeUndefined();
	});
});
