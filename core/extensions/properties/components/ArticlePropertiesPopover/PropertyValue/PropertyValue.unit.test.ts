import { PropertyTypes } from "@ext/properties/models";
import { DatePropertyValue } from "./DatePropertyValue";
import { EnumPropertyValue } from "./EnumPropertyValue";
import { FlagPropertyValue } from "./FlagPropertyValue";
import { ManyPropertyValue } from "./ManyPropertyValue";
import { NumericPropertyValue } from "./NumericPropertyValue";
import { getPropertyValueComponent } from "./PropertyValue";
import { TextPropertyValue } from "./TextPropertyValue";

describe("getPropertyValueComponent", () => {
	it.each([
		[PropertyTypes.enum, EnumPropertyValue],
		[PropertyTypes.many, ManyPropertyValue],
		[PropertyTypes.text, TextPropertyValue],
		[PropertyTypes.numeric, NumericPropertyValue],
		[PropertyTypes.date, DatePropertyValue],
		[PropertyTypes.flag, FlagPropertyValue],
	])("uses a dedicated component for %s", (type, component) => {
		expect(getPropertyValueComponent(type)).toBe(component);
	});
});
