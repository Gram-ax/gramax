import { ClientCacheZone, clientCache } from "@core-ui/cache/ClientCache";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import Theme from "@ext/Theme/Theme";
import { renderHook, waitFor } from "@testing-library/react";
import useLoadedCatalogLogo from "./useLoadedCatalogLogo";

let mockTheme = Theme.light;
const mockFetchLogoImage = jest.fn(async (_url: string): Promise<Blob | null> => new Blob(["logo"]));

jest.mock("@ext/Theme/useTheme", () => ({ useTheme: () => mockTheme }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({
		getLogoUrl: (name: string, theme: string) => `/api/catalog/logo?catalogName=${name}&theme=${theme}`,
	}),
}));
jest.mock("./fetchLogoImage", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (url: string) => mockFetchLogoImage(url),
}));

const link = (logo: string | null, logoDark: string | null = null) =>
	({ name: "docs", logo, logoDark, status: "ready" }) as CatalogLink;

beforeAll(() => {
	globalThis.URL.createObjectURL = () => "blob:logo";
	globalThis.URL.revokeObjectURL = () => undefined;
});

beforeEach(() => {
	clientCache.clear(ClientCacheZone.CatalogLogo);
	mockFetchLogoImage.mockClear();
	mockTheme = Theme.light;
});

describe("useLoadedCatalogLogo", () => {
	test("a catalog without a logo asks the backend nothing", () => {
		const { result } = renderHook(() => useLoadedCatalogLogo(link(null)));

		expect(result.current).toBeNull();
		expect(mockFetchLogoImage).not.toHaveBeenCalled();
	});

	test("an icon or an emoji logo comes from the link without a request", () => {
		const icon = renderHook(() => useLoadedCatalogLogo(link("icon:book:blue")));
		const emoji = renderHook(() => useLoadedCatalogLogo(link("emoji:📘")));

		expect(icon.result.current).toEqual({ iconCode: "book", iconColor: "blue" });
		expect(emoji.result.current).toEqual({ emoji: "📘" });
		expect(mockFetchLogoImage).not.toHaveBeenCalled();
	});

	test("a file logo is one image request for the current theme", async () => {
		mockTheme = Theme.dark;
		const { result } = renderHook(() => useLoadedCatalogLogo(link("logo.svg")));

		await waitFor(() => expect(result.current).toEqual({ src: "blob:logo" }));
		expect(mockFetchLogoImage.mock.calls).toEqual([["/api/catalog/logo?catalogName=docs&theme=dark"]]);
	});

	test("the dark theme shows the dark logo when the catalog has one", () => {
		mockTheme = Theme.dark;
		const { result } = renderHook(() => useLoadedCatalogLogo(link("logo.svg", "emoji:🌙")));

		expect(result.current).toEqual({ emoji: "🌙" });
		expect(mockFetchLogoImage).not.toHaveBeenCalled();
	});
});
