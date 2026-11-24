import { createEventEmitter } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import { CatalogViewProvider } from "./CatalogViewProvider";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "docportal",
}));

const missingRef = () => Promise.reject(new Error("reference 'refs/tags/v1' not found"));

const portalCatalog = (exists: () => Promise<boolean>) => {
	const events = createEventEmitter<CatalogEvents>();
	const catalog = { name: "docs", basePath: new Path("docs:v1"), events } as unknown as Catalog;
	const provider = new CatalogViewProvider({ exists } as unknown as FileProvider, catalog);
	return { provider, events, catalog };
};

describe("CatalogViewProvider on the portal", () => {
	let unhandled: jest.Mock;
	let consoleError: jest.SpyInstance;

	beforeEach(() => {
		unhandled = jest.fn();
		process.on("unhandledRejection", unhandled);
		consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
	});

	afterEach(() => {
		process.off("unhandledRejection", unhandled);
		consoleError.mockRestore();
	});

	const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

	test("a sync of a version whose ref is gone does not leave a rejection unhandled", async () => {
		const exists = jest.fn(missingRef);
		const { events, catalog } = portalCatalog(exists);
		await settle();

		await events.emit("sync", { catalog } as never);
		await settle();

		expect(exists).toHaveBeenCalledTimes(2);
		expect(unhandled).not.toHaveBeenCalled();
	});

	test("a request for views still reports the failure after a background read gave up", async () => {
		const { provider } = portalCatalog(jest.fn(missingRef));
		await settle();

		await expect(provider.getViews(0, 1)).rejects.toThrow("not found");
	});
});
