import { useCatalogViewSettings } from "@ext/catalog/views/logic/hooks/useCatalogViewSettings";
import { HIERARCHY_GROUPING } from "@ext/catalog/views/logic/utils/resolveGroupBy";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import { act, renderHook } from "@testing-library/react";

const mockCatalog: { name: string; resolvedView: CatalogView } = { name: "alpha", resolvedView: null };

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: mockCatalog }),
}));

jest.mock("@core-ui/hooks/useApi", () => ({ useDeferApi: () => ({ call: jest.fn() }) }));

const tempView = (overrides: Partial<CatalogView>): CatalogView =>
	({
		id: "temp",
		name: "Temporary view",
		filters: [],
		properties: [],
		options: { temp: true },
		...overrides,
	}) as CatalogView;

const openCatalog = (name: string, resolvedView: CatalogView = null) => {
	mockCatalog.name = name;
	mockCatalog.resolvedView = resolvedView;
};

describe("useCatalogViewSettings", () => {
	beforeEach(() => openCatalog("alpha"));

	it("shows the applied temporary view in the draft", () => {
		openCatalog("alpha", tempView({ filters: [{ id: "st4tus", value: ["Draft"] }], groupBy: ["te4ms"] }));

		const { result } = renderHook(() => useCatalogViewSettings({ items: [] }));

		expect(result.current.form.getValues("filters")).toEqual([{ id: "st4tus", value: ["Draft"] }]);
		expect(result.current.form.getValues("groupBy")).toEqual(["te4ms"]);
	});

	it("keeps the draft empty for a saved view, which the list shows instead", () => {
		openCatalog("alpha", {
			id: "saved",
			name: "Without drafts",
			filters: [{ id: "st4tus", value: ["Draft"] }],
			groupBy: ["te4ms"],
		} as CatalogView);

		const { result } = renderHook(() => useCatalogViewSettings({ items: [] }));

		expect(result.current.form.getValues("filters")).toEqual([]);
		expect(result.current.form.getValues("groupBy")).toEqual(HIERARCHY_GROUPING);
	});

	it("leaves the draft alone while the same catalog stays open", () => {
		const { result, rerender } = renderHook(() => useCatalogViewSettings({ items: [] }));

		act(() => result.current.form.setValue("filters", [{ id: "te4ms", value: ["Backend"] }]));
		openCatalog("alpha", tempView({ filters: [{ id: "st4tus", value: ["Draft"] }] }));
		rerender();

		expect(result.current.form.getValues("filters")).toEqual([{ id: "te4ms", value: ["Backend"] }]);
	});

	it("follows the catalog the reader switches to", () => {
		openCatalog("alpha", tempView({ filters: [{ id: "st4tus", value: ["Draft"] }] }));
		const { result, rerender } = renderHook(() => useCatalogViewSettings({ items: [] }));

		openCatalog("beta", tempView({ filters: [{ id: "te4ms", value: ["Backend"] }] }));
		rerender();

		expect(result.current.form.getValues("filters")).toEqual([{ id: "te4ms", value: ["Backend"] }]);
	});

	it("empties the draft when the next catalog has no view applied", () => {
		openCatalog("alpha", tempView({ filters: [{ id: "st4tus", value: ["Draft"] }], groupBy: ["te4ms"] }));
		const { result, rerender } = renderHook(() => useCatalogViewSettings({ items: [] }));

		openCatalog("beta");
		rerender();

		expect(result.current.form.getValues("filters")).toEqual([]);
		expect(result.current.form.getValues("groupBy")).toEqual(HIERARCHY_GROUPING);
	});

	it("leaves the name empty so a saved view is not born called Temporary view", () => {
		openCatalog("alpha", tempView({ groupBy: ["te4ms"] }));

		const { result } = renderHook(() => useCatalogViewSettings({ items: [] }));

		expect(result.current.form.getValues("name")).toBe("");
	});
});
