import FetchService from "@core-ui/ApiServices/FetchService";
import type Url from "@core-ui/ApiServices/Types/Url";
import { ClientCacheZone, clientCache } from "@core-ui/cache/ClientCache";
import type { ViewRenderGroup } from "@ext/properties/models";
import { Display } from "@ext/properties/models/display";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useViewRenderData } from "./useViewRenderData";

const url = { toString: () => "/api/catalog/view/getRenderData?catalogName=docs" } as Url;
const content = [{ group: null, articles: [] }] as ViewRenderGroup[];
const props = {
	url,
	defs: [],
	orderby: [],
	groupby: [],
	select: [],
	display: Display.List,
};

describe("useViewRenderData", () => {
	beforeEach(() => {
		clientCache.clear(ClientCacheZone.ViewRenderData);
		jest.restoreAllMocks();
	});

	it("returns cached content during the first render after remount", async () => {
		const fetch = jest.spyOn(FetchService, "fetch").mockResolvedValue({
			ok: true,
			json: async () => content,
		} as never);
		const first = renderHook(() => useViewRenderData(props));

		await waitFor(() => expect(first.result.current).toBe(content));
		first.unmount();

		const second = renderHook(() => useViewRenderData(props));

		expect(second.result.current).toBe(content);
		expect(fetch).toHaveBeenCalledTimes(1);
		second.unmount();
	});

	it("shares an in-flight request between concurrent views", async () => {
		let resolveFetch: (response: unknown) => void;
		const fetch = jest.spyOn(FetchService, "fetch").mockReturnValue(
			new Promise((resolve) => {
				resolveFetch = resolve;
			}) as never,
		);
		const first = renderHook(() => useViewRenderData(props));
		const second = renderHook(() => useViewRenderData(props));

		expect(fetch).toHaveBeenCalledTimes(1);
		resolveFetch!({
			ok: true,
			json: async () => content,
		});

		await waitFor(() => expect(first.result.current).toBe(content));
		expect(second.result.current).toBe(content);
	});

	it("reloads an open view after the client cache is invalidated", async () => {
		const updatedContent = [{ group: ["updated"], articles: [] }] as ViewRenderGroup[];
		const fetch = jest
			.spyOn(FetchService, "fetch")
			.mockResolvedValueOnce({ ok: true, json: async () => content } as never)
			.mockResolvedValueOnce({ ok: true, json: async () => updatedContent } as never);
		const view = renderHook(() => useViewRenderData(props));
		await waitFor(() => expect(view.result.current).toBe(content));

		act(() => clientCache.clear());

		await waitFor(() => expect(view.result.current).toBe(updatedContent));
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it("keeps rendered content visible while invalidated data reloads", async () => {
		const updatedContent = [{ group: ["updated"], articles: [] }] as ViewRenderGroup[];
		let resolveReload: (response: unknown) => void;
		jest.spyOn(FetchService, "fetch")
			.mockResolvedValueOnce({ ok: true, json: async () => content } as never)
			.mockReturnValueOnce(
				new Promise((resolve) => {
					resolveReload = resolve;
				}) as never,
			);
		const view = renderHook(() => useViewRenderData(props));
		await waitFor(() => expect(view.result.current).toBe(content));

		act(() => clientCache.clear());

		expect(view.result.current).toBe(content);
		resolveReload!({ ok: true, json: async () => updatedContent });
		await waitFor(() => expect(view.result.current).toBe(updatedContent));
	});
});
