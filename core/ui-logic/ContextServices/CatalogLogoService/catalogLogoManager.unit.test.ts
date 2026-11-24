import { act, renderHook } from "@testing-library/react";
import { useCatalogLogo } from "./catalogLogoHooks";

let mockFetcher: (url: { toString(): string }) => Promise<unknown>;
let mockWatchCallbacks: (() => Promise<void> | void)[] = [];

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
		mockWatchCallbacks.push(callback);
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
	};
	const getCreator = () => apiUrlCreator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

const runWatchCallbacks = async () => {
	const callbacks = mockWatchCallbacks;
	mockWatchCallbacks = [];
	await act(async () => {
		await Promise.all(callbacks.map((callback) => expect(callback()).resolves.toBeUndefined()));
	});
};

describe("useCatalogLogo", () => {
	beforeEach(() => {
		mockWatchCallbacks = [];
	});

	it("does not reject when the logo request never reaches the server", async () => {
		// NextFetcher rethrows a browser network failure with the route in front of it.
		mockFetcher = async () => {
			throw new Error("[/api/catalog/logo] Failed to fetch");
		};
		const { result } = renderHook(() => useCatalogLogo("docs"));

		await runWatchCallbacks();
		expect(result.current.isLoadingDark).toBe(false);
		expect(result.current.isLoadingLight).toBe(false);
	});

	it("shows no logo when the catalog has none", async () => {
		mockFetcher = async () => ({ ok: false, status: 404, body: null });
		const { result } = renderHook(() => useCatalogLogo("docs"));

		await runWatchCallbacks();
		expect(result.current.lightLogo).toBeFalsy();
		expect(result.current.darkLogo).toBeFalsy();
		expect(result.current.isLoadingLight).toBe(false);
	});
});
