import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { act, render } from "@testing-library/react";
import CatalogLogoService from "./Context";

type FakeResponse = { ok: boolean; status: number; body: unknown; json: () => Promise<unknown> };

const mockRequested: string[] = [];
let mockAnswer: (url: string) => FakeResponse;

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (name: string) =>
		name === "useImage"
			? () => undefined
			: async (url: { toString(): string }) => {
					mockRequested.push(url.toString());
					return mockAnswer(url.toString());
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
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { link: { name: "secret" } } }),
}));
jest.mock("@ext/settings/logic/hooks", () => ({ useSetting: () => ["light"] }));

const refused = (): FakeResponse => ({
	ok: false,
	status: 401,
	body: "{}",
	json: async () => ({ message: "Sign in to do this" }),
});

describe("CatalogLogoService on the page of a catalog the visitor cannot read", () => {
	beforeEach(() => {
		mockRequested.length = 0;
		(ErrorConfirmService.notify as jest.Mock).mockClear();
	});

	test("the refused logo reads show no dialog over the page that already says so", async () => {
		mockAnswer = refused;

		await act(async () => {
			render(<CatalogLogoService.Init>{<p>page</p>}</CatalogLogoService.Init>);
		});

		expect(mockRequested.some((url) => url.includes("/api/catalog/logo"))).toBe(true);
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});
});
