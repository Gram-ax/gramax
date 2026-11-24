import applyTempView from "./applyTempView";

describe("catalog/views/applyTemp", () => {
	it("invalidates cached navigation after changing the temporary view", async () => {
		const applyTemp = jest.fn().mockResolvedValue(undefined);
		const invalidateCatalog = jest.fn();
		const catalog = {
			customProviders: { viewProvider: { applyTempView: applyTemp } },
			getItems: () => [],
		};
		const workspace = {
			getCatalog: jest.fn().mockResolvedValue(catalog),
			path: () => "/workspace",
		};
		Reflect.set(applyTempView, "_app", {
			cache: { invalidateCatalog },
			wm: { current: () => workspace },
		});
		const ctx = {} as never;
		const view = { id: "temp", name: "Temporary" } as never;

		await applyTempView.do({ catalogName: "docs", ctx, view });

		expect(applyTemp).toHaveBeenCalledWith(catalog, view);
		expect(invalidateCatalog).toHaveBeenCalledWith({
			catalogName: "docs",
			workspacePath: "/workspace",
		});
	});
});
