import { type Property, PropertyTypes } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { reorderProperties } from "./reorderProperties";

const property = (id: string): Property => ({
	id,
	name: id,
	type: PropertyTypes.text,
	style: PropertyColor.blue,
});

describe("reorderProperties", () => {
	it("moves a property by its stable id", () => {
		const properties = [property("first"), property("second"), property("third")];

		const reordered = reorderProperties(properties, "third", "first");

		expect(reordered.map(({ id }) => id)).toEqual(["third", "first", "second"]);
		expect(reordered).not.toBe(properties);
	});

	it("keeps the original array when the drop does not change the order", () => {
		const properties = [property("first"), property("second")];

		expect(reorderProperties(properties, "first", "first")).toBe(properties);
		expect(reorderProperties(properties, "missing", "second")).toBe(properties);
		expect(reorderProperties(properties, "first", "missing")).toBe(properties);
	});
});
