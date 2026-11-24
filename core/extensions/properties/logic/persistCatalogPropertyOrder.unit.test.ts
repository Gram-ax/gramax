import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import { type Property, PropertyTypes } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { persistCatalogPropertyOrder } from "./persistCatalogPropertyOrder";

const property = (id: string): Property => ({ id, name: id, type: PropertyTypes.text, style: PropertyColor.blue });

describe("persistCatalogPropertyOrder", () => {
	it("updates optimistically and saves the reordered array in the catalog payload", async () => {
		const previous = [property("first"), property("second")];
		const next = [previous[1], previous[0]];
		const update = jest.fn();
		const save = jest.fn().mockResolvedValue(true);

		const result = await persistCatalogPropertyOrder(
			{ name: "catalog", title: "Catalog", properties: previous } as ClientCatalogProps,
			next,
			{ save, update },
		);

		expect(update).toHaveBeenCalledTimes(1);
		expect(update).toHaveBeenCalledWith(next);
		expect(save).toHaveBeenCalledWith(expect.objectContaining({ properties: next, title: "Catalog" }));
		expect(result).toBe(true);
	});

	it("restores the confirmed order when saving fails", async () => {
		const previous = [property("first"), property("second")];
		const next = [previous[1], previous[0]];
		const update = jest.fn();

		const result = await persistCatalogPropertyOrder(
			{ name: "catalog", properties: previous } as ClientCatalogProps,
			next,
			{ save: jest.fn().mockResolvedValue(false), update },
		);

		expect(update.mock.calls).toEqual([[next], [previous]]);
		expect(result).toBe(false);
	});

	it("restores the confirmed order when saving throws", async () => {
		const previous = [property("first"), property("second")];
		const next = [previous[1], previous[0]];
		const update = jest.fn();

		const result = await persistCatalogPropertyOrder(
			{ name: "catalog", properties: previous } as ClientCatalogProps,
			next,
			{ save: jest.fn().mockRejectedValue(new Error("offline")), update },
		);

		expect(update.mock.calls).toEqual([[next], [previous]]);
		expect(result).toBe(false);
	});
});
