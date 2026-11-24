import type Path from "@core/FileProvider/Path/Path";
import CatalogProperty from "@ext/properties/logic/catalogProperty";
import { PropertyTypes } from "@ext/properties/models";

const article = { props: { properties: [{ id: "status", name: "status", value: ["wip"] }] } };

type FakeCatalog = { findItemByItemPath: () => unknown };

const makeCatalog = (updated: { props?: unknown }[]) =>
	({
		props: {
			properties: [
				{ id: "status", name: "status", type: PropertyTypes.enum, values: ["wip", "done"] },
				{ id: "team", name: "team", type: PropertyTypes.many, values: ["front", "back"] },
			],
		},
		findItemByItemPath: () => article,
		updateItemProps: (_item: unknown, props: unknown) => {
			updated.push({ props });
		},
	}) as unknown as FakeCatalog;

describe("CatalogProperty.update", () => {
	it("writes the new value of a known property", async () => {
		const updated: { props?: unknown }[] = [];
		await new CatalogProperty(makeCatalog(updated) as never).update({} as Path, "status", "done");

		expect(updated).toHaveLength(1);
		const properties = (updated[0].props as { properties: { id: string; value: string[] }[] }).properties;
		expect(properties).toEqual([expect.objectContaining({ id: "status", value: ["done"] })]);
	});

	it("writes nothing for a property the catalog does not have, instead of wiping the article's properties", async () => {
		const updated: { props?: unknown }[] = [];
		await new CatalogProperty(makeCatalog(updated) as never).update({} as Path, "gone", "wip");

		expect(updated).toEqual([]);
	});

	it("replaces the whole value list of a multi-value property", async () => {
		const updated: { props?: unknown }[] = [];
		await new CatalogProperty(makeCatalog(updated) as never).setValues({} as Path, "team", ["front", "back"]);

		expect(updated).toHaveLength(1);
		const properties = (updated[0].props as { properties: { id: string; value: string[] }[] }).properties;
		expect(properties.find((prop) => prop.id === "team")?.value).toEqual(["front", "back"]);
	});

	it("keeps the other properties untouched while replacing one", async () => {
		const updated: { props?: unknown }[] = [];
		await new CatalogProperty(makeCatalog(updated) as never).setValues({} as Path, "team", ["front"]);

		const properties = (updated[0].props as { properties: { id: string }[] }).properties;
		expect(properties.map((prop) => prop.id).sort()).toEqual(["status", "team"]);
	});

	it("removes the property when the new list is empty", async () => {
		const updated: { props?: unknown }[] = [];
		await new CatalogProperty(makeCatalog(updated) as never).setValues({} as Path, "status", []);

		const properties = (updated[0].props as { properties: { id: string }[] }).properties;
		expect(properties.map((prop) => prop.id)).toEqual([]);
	});

	it("writes nothing for a property the catalog does not have", async () => {
		const updated: { props?: unknown }[] = [];
		await new CatalogProperty(makeCatalog(updated) as never).setValues({} as Path, "gone", ["x"]);

		expect(updated).toEqual([]);
	});

	it("moves one value of a multi-value property and keeps the rest", async () => {
		const updated: { props?: unknown }[] = [];
		const catalog = makeCatalog(updated);
		catalog.findItemByItemPath = () => ({
			props: { properties: [{ id: "team", name: "team", value: ["front", "back"] }] },
		});

		await new CatalogProperty(catalog as never).moveValue({} as Path, "team", "front", "design");

		const properties = (updated[0].props as { properties: { id: string; value: string[] }[] }).properties;
		expect(properties.find((prop) => prop.id === "team")?.value).toEqual(["back", "design"]);
	});

	it("drops the value the occurrence carried when the target group has none", async () => {
		const updated: { props?: unknown }[] = [];
		const catalog = makeCatalog(updated);
		catalog.findItemByItemPath = () => ({
			props: { properties: [{ id: "team", name: "team", value: ["front", "back"] }] },
		});

		await new CatalogProperty(catalog as never).moveValue({} as Path, "team", "front", null);

		const properties = (updated[0].props as { properties: { id: string; value: string[] }[] }).properties;
		expect(properties.find((prop) => prop.id === "team")?.value).toEqual(["back"]);
	});

	it("replaces the value of a single-value property, whatever it carried before", async () => {
		const updated: { props?: unknown }[] = [];
		await new CatalogProperty(makeCatalog(updated) as never).moveValue({} as Path, "status", null, "done");

		const properties = (updated[0].props as { properties: { id: string; value: string[] }[] }).properties;
		expect(properties.find((prop) => prop.id === "status")?.value).toEqual(["done"]);
	});

	it("removes a single-value property when the target group has no value", async () => {
		const updated: { props?: unknown }[] = [];
		await new CatalogProperty(makeCatalog(updated) as never).moveValue({} as Path, "status", "wip", null);

		const properties = (updated[0].props as { properties: { id: string }[] }).properties;
		expect(properties.map((prop) => prop.id)).toEqual([]);
	});
});
