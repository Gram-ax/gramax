import FetchService from "@core-ui/ApiServices/FetchService";
import { useLogoManager, useWorkspaceAssets } from "@core-ui/ContextServices/WorkspaceAssetsService";
import Theme from "@ext/Theme/Theme";
import { act, renderHook } from "@testing-library/react";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const apiUrlCreator = {
		getHomeLogo: (path: string, theme: string) => ({
			pathname: `/api/workspace/assets/homeLogo/get`,
			path,
			theme,
		}),
		getCustomStyleAsset: (path: string) => ({ pathname: `/api/workspace/assets/getCustomStyle`, path }),
	};
	const getCreator = () => apiUrlCreator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

const mockFetch = FetchService.fetch as jest.MockedFunction<typeof FetchService.fetch>;

const networkError = (pathname: string) => new Error(`[${pathname}] NetworkError when attempting to fetch resource.`);

describe("WorkspaceAssetsService background reads", () => {
	beforeEach(() => {
		mockFetch.mockReset();
	});

	it("getLogo resolves to no logo when the request fails at the network level", async () => {
		mockFetch.mockResolvedValue({ ok: true, text: async () => "" } as never);
		const { result } = renderHook(() => useLogoManager("/data/ws", Theme.dark, true));
		mockFetch.mockRejectedValue(networkError("/api/workspace/assets/homeLogo/get"));

		let logo: string;
		await act(async () => {
			logo = await result.current.getLogo();
		});

		expect(logo).toBe("");
		expect(result.current.isLoading).toBe(false);
	});

	it("getCustomStyle resolves to no style when the request fails at the network level", async () => {
		mockFetch.mockResolvedValue({ ok: true, text: async () => "" } as never);
		const { result } = renderHook(() => useWorkspaceAssets("/data/ws"));
		await act(async () => {});
		mockFetch.mockRejectedValue(networkError("/api/workspace/assets/getCustomStyle"));

		await expect(result.current.getCustomStyle()).resolves.toBe("");
	});
});
