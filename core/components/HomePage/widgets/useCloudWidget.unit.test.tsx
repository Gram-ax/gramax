import type { WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useCloudWidget } from "./useCloudWidget";

const mockFetch = jest.fn();
const mockAttach = jest.fn();
const mockApi = { getCloudWidgetContent: jest.fn().mockReturnValue("widget-url") };
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: { current: () => ({ path: "cloud", enterpriseCloud: { url: "https://cloud.example.com" } }) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApi,
}));
jest.mock("../store/homepageLayoutStore", () => ({
	useHomepageLayoutStore: { getState: () => ({ attachCloudWidget: mockAttach }) },
}));

const widget: WidgetLayoutItem = { type: "widget", widget: "html", id: "id", hash: "version", w: 2, h: 4, props: {} };
beforeEach(() => jest.clearAllMocks());

it("loads absent content and attaches it to the matching workspace", async () => {
	const loaded = { ...widget, props: { html: "<p>loaded</p>" } };
	mockFetch.mockResolvedValue({ ok: true, json: async () => loaded });
	renderHook(() => useCloudWidget(widget));
	await waitFor(() => expect(mockAttach).toHaveBeenCalledWith("cloud", loaded));
	expect(mockFetch.mock.calls[0][4]).toBe(false);
});

it("does not request content already attached to the widget", () => {
	renderHook(() => useCloudWidget({ ...widget, props: { html: "cached" } }));
	expect(mockFetch).not.toHaveBeenCalled();
});

it("offers retry after a failed load and can recover", async () => {
	mockFetch
		.mockResolvedValueOnce({ ok: false })
		.mockResolvedValue({ ok: true, json: async () => ({ ...widget, props: { html: "loaded" } }) });
	const { result } = renderHook(() => useCloudWidget(widget));
	await waitFor(() => expect(result.current.failed).toBe(true));
	act(() => result.current.retry());
	await waitFor(() => expect(mockAttach).toHaveBeenCalledTimes(1));
});
