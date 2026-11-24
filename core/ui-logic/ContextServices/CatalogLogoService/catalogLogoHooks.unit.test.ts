import { act, renderHook } from "@testing-library/react";
import { useGetCatalogLogoSrc } from "./catalogLogoHooks";

let mockFetcher: (url: { toString(): string }) => Promise<unknown>;
let mockWatchCallback: () => Promise<void> | void;

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (name: string) =>
		name === "useImage" ? () => undefined : (url: { toString(): string }) => mockFetcher(url),
}));
// useWatch runs the callback as `void callback()`; the test runs it itself to see whether it rejects.
jest.mock("@core-ui/hooks/useWatch", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => undefined,
	useWatchClient: (callback: () => Promise<void> | void) => {
		mockWatchCallback = callback;
	},
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const { default: Url } = jest.requireActual("@core-ui/ApiServices/Types/Url");
	const apiUrlCreator = {
		getLogoUrl: (catalogName: string, theme: string) =>
			Url.fromBasePath("/api/catalog/logo", "", { catalogName, theme }),
		catalogLogoExist: (catalogName: string, theme: string) =>
			Url.fromBasePath("/api/catalog/logo/exist", "", { catalogName, theme }),
	};
	const getCreator = () => apiUrlCreator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@ext/settings/logic/hooks", () => ({ useSetting: () => ["light"] }));

describe("useGetCatalogLogoSrc", () => {
	it("does not reject when the logo check never reaches the server", async () => {
		// NextFetcher rethrows a browser network failure with the route in front of it.
		mockFetcher = async () => {
			throw new Error("[/api/catalog/logo/exist] Failed to fetch");
		};
		const { result } = renderHook(() => useGetCatalogLogoSrc("docs"));

		await act(async () => {
			await expect(mockWatchCallback()).resolves.toBeUndefined();
		});
		expect(result.current.logo).toBeNull();
	});

	it("shows the logo the server reports", async () => {
		mockFetcher = async (url) => ({
			ok: true,
			status: 200,
			body: "{}",
			json: async () => (url.toString().includes("light") ? { isExist: true, emoji: "📘" } : { isExist: false }),
		});
		const { result } = renderHook(() => useGetCatalogLogoSrc("docs"));

		await act(async () => {
			await mockWatchCallback();
		});
		expect(result.current.logo).toEqual({ emoji: "📘" });
	});
});
