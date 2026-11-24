import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { act, renderHook } from "@testing-library/react";
import { useApplyView } from "./useApplyView";

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async () => ({ ok: false, status: 403, json: async () => ({ message: "no permission" }) }),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const { default: Url } = jest.requireActual("@core-ui/ApiServices/Types/Url");
	const apiUrlCreator = {
		applyCatalogView: (viewId: string) =>
			Url.fromBasePath("/api/catalog/views/applyView", "", { catalogName: "secret", viewId }),
	};
	const getCreator = () => apiUrlCreator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: {} }),
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: unknown) => unknown) => selector({ data: { logicPath: "docs/open" } }),
}));
jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ pushPath: jest.fn() }),
}));

describe("Applying a catalog view the server refuses", () => {
	beforeEach(() => {
		(ErrorConfirmService.notify as jest.Mock).mockClear();
	});

	test("is silent when it follows the page's address", async () => {
		const { result } = renderHook(() => useApplyView({ background: true }));

		await act(() => result.current("by-status"));

		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test("tells the user why when the user picked the view", async () => {
		const { result } = renderHook(() => useApplyView());

		await act(() => result.current("by-status"));

		expect(ErrorConfirmService.notify).toHaveBeenCalledWith({ message: "no permission" });
	});
});
