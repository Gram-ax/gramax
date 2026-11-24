import type { PaginatedItemsResponse } from "@ext/enterprise/components/admin/settings/metrics/components/filters/hooks/useInfiniteSelectList";
import { useSearchMetricsCatalogLabels } from "@ext/enterprise/components/admin/settings/metrics/search/filters/useSearchMetricsCatalogLabels";
import type { SearchMetricsCatalogsResponse } from "@ext/enterprise/components/admin/settings/metrics/types";
import { act, renderHook, waitFor } from "@testing-library/react";

const response = (catalogs: string[], titles?: Record<string, string>): SearchMetricsCatalogsResponse => ({
	catalogs,
	titles,
	hasMore: false,
	nextCursor: null,
});

const render = (getCatalogs: jest.Mock) => renderHook(() => useSearchMetricsCatalogLabels(getCatalogs));

describe("useSearchMetricsCatalogLabels", () => {
	it("lists catalogs by name and labels them with their titles", async () => {
		const getCatalogs = jest
			.fn()
			.mockResolvedValue(response(["algoritmy", "untitled"], { algoritmy: "Алгоритмы КЦ" }));
		const { result } = render(getCatalogs);

		let page: PaginatedItemsResponse | null = null;
		await act(async () => {
			page = await result.current.fetchCatalogs("алго", 25, 0);
		});

		expect(getCatalogs).toHaveBeenCalledWith("алго", 25, 0);
		expect(page).toEqual({ items: ["algoritmy", "untitled"], hasMore: false, nextCursor: null });
		expect(result.current.getLabel("algoritmy")).toBe("Алгоритмы КЦ");
		expect(result.current.getLabel("untitled")).toBe("untitled");
	});

	it("loads titles of selected catalogs that no page has brought yet", async () => {
		const getCatalogs = jest
			.fn()
			.mockResolvedValueOnce(response(["algoritmy"], { algoritmy: "Алгоритмы КЦ" }))
			.mockResolvedValueOnce(response(["card-campaigns-pilot"], { "card-campaigns-pilot": "Акции по картам" }));
		const { result } = render(getCatalogs);

		await act(() => result.current.fetchCatalogs());
		act(() => result.current.loadLabels(["algoritmy", "card-campaigns-pilot"]));

		expect(getCatalogs).toHaveBeenLastCalledWith(undefined, 1, undefined, ["card-campaigns-pilot"]);
		await waitFor(() => expect(result.current.getLabel("card-campaigns-pilot")).toBe("Акции по картам"));
	});

	it("does not ask again for catalogs it already knows", async () => {
		const getCatalogs = jest.fn().mockResolvedValue(response(["algoritmy"]));
		const { result } = render(getCatalogs);

		await act(() => result.current.fetchCatalogs());
		act(() => result.current.loadLabels(["algoritmy"]));

		expect(getCatalogs).toHaveBeenCalledTimes(1);
	});

	it("asks for a name once even when GES does not return it", async () => {
		const getCatalogs = jest.fn().mockResolvedValue(response([]));
		const { result } = render(getCatalogs);

		act(() => result.current.loadLabels(["removed-catalog"]));
		await waitFor(() => expect(getCatalogs).toHaveBeenCalledTimes(1));
		act(() => result.current.loadLabels(["removed-catalog"]));

		expect(getCatalogs).toHaveBeenCalledTimes(1);
		expect(result.current.getLabel("removed-catalog")).toBe("removed-catalog");
	});

	it("shows the technical name when GES sends no titles", async () => {
		const getCatalogs = jest.fn().mockResolvedValue(response(["algoritmy"]));
		const { result } = render(getCatalogs);

		await act(() => result.current.fetchCatalogs());

		expect(result.current.getLabel("algoritmy")).toBe("algoritmy");
	});
});
