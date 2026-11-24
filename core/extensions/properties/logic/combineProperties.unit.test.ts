import { type Property, PropertyTypes, type PropertyValue } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import combineProperties from "./combineProperties";

const property = (id: string): Property => ({
	id,
	name: id,
	style: PropertyColor.blue,
	type: PropertyTypes.text,
});

describe("combineProperties", () => {
	it("returns article properties in the current catalog property order", () => {
		const first = property("first");
		const second = property("second");
		const articleProperties: PropertyValue[] = [
			{ id: first.id, value: ["first value"] },
			{ id: second.id, value: ["second value"] },
		];
		const catalogProperties = new Map([
			[second.id, second],
			[first.id, first],
		]);

		const result = combineProperties(articleProperties, catalogProperties);

		expect(result.map(({ id }) => id)).toEqual(["second", "first"]);
		expect(result.map(({ value }) => value)).toEqual([["second value"], ["first value"]]);
	});
});
