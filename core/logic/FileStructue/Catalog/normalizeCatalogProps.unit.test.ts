import { type Property, PropertyTypes } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { type CatalogProps, normalizeCatalogProps } from "./CatalogProps";

const propsWithTitle = (title: unknown): CatalogProps => ({ title }) as CatalogProps;

const status: Property = { id: "status", name: "Status", type: PropertyTypes.enum };
const propsWithStyle = (style: string): CatalogProps => ({ properties: [{ ...status, style }] }) as CatalogProps;
const styleOf = (props: CatalogProps) => props.properties[0].style;

describe("normalizeCatalogProps", () => {
	test("keeps string title and other properties", () => {
		const props: CatalogProps = { title: "Catalog", description: "Description" };

		expect(normalizeCatalogProps(props)).toEqual(props);
	});

	test.each([
		[123, "123"],
		[0, "0"],
		[true, "true"],
		[false, "false"],
	])("converts scalar title %p to string", (title, expected) => {
		expect(normalizeCatalogProps(propsWithTitle(title)).title).toBe(expected);
	});

	test.each([null, ["Catalog"], { ru: "Название" }])("removes unsupported title %p", (title) => {
		expect(normalizeCatalogProps(propsWithTitle(title))).not.toHaveProperty("title");
	});

	test("does not mutate source properties", () => {
		const props = propsWithTitle(123);

		const result = normalizeCatalogProps(props);

		expect(result).not.toBe(props);
		expect((props as { title: unknown }).title).toBe(123);
		expect(result.title).toBe("123");
	});

	test.each([
		["red-orange", PropertyColor.red],
		["orange-red", PropertyColor.orange],
		["bright-orange", PropertyColor.orange],
		["dark-orange", PropertyColor.yellow],
		["orange-green", PropertyColor.yellow],
		["red-green", PropertyColor.yellow],
		["green-orange", PropertyColor.lime],
		["blue-green", PropertyColor.green],
		["pink-blue", PropertyColor.blue],
		["purple-blue", PropertyColor.blue],
		["blue-purple", PropertyColor.lavender],
		["pink-purple", PropertyColor.purple],
		["purple-orange", PropertyColor.purple],
		["blue-pink", PropertyColor.pink],
		["black", PropertyColor.gray],
	])("reads the card style %p of a property as the %p color its tag had", (style, color) => {
		expect(styleOf(normalizeCatalogProps(propsWithStyle(style)))).toBe(color);
	});

	test.each(Object.values(PropertyColor))("keeps the property color %p", (color) => {
		expect(styleOf(normalizeCatalogProps(propsWithStyle(color)))).toBe(color);
	});

	test("drops a property style it does not know", () => {
		expect(normalizeCatalogProps(propsWithStyle("rainbow")).properties[0]).not.toHaveProperty("style");
	});

	test("leaves a property without a style as it is", () => {
		expect(normalizeCatalogProps({ properties: [status] }).properties).toEqual([status]);
	});
});
