/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

const mockFetch = jest.fn();
const mockNotify = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ basePath: "" }) }));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({ getScopedPageDataByArticleData: () => "page/getScopedPageDataByArticleData" }),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	__esModule: true,
	default: { notify: (error: unknown) => mockNotify(error) },
}));

import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import { renderHook, waitFor } from "@testing-library/react";
import useGetArticleContextData from "./useGetArticleContextData";

const load = () => renderHook(() => useGetArticleContextData({ articlePath: "A/article.md", catalogName: "A" }));

beforeEach(() => {
	mockFetch.mockReset();
	mockNotify.mockReset();
});

it("reports a refused page as a failed load, without an error dialog of its own", async () => {
	mockFetch.mockResolvedValue({ ok: false });

	const { result } = load();

	await waitFor(() => expect(result.current.loadFailed).toBe(true));
	expect(mockNotify).not.toHaveBeenCalled();
});

it("hands an unexpected error to the standard error dialog instead of turning it into a failed load", async () => {
	const cause = new Error("network is down");
	mockFetch.mockRejectedValue(cause);

	const { result } = load();

	await waitFor(() => expect(mockNotify).toHaveBeenCalledTimes(1));
	expect(mockNotify.mock.calls[0][0].props.errorCode).toBe(ErrorCode.CommandFailed);
	expect(mockNotify.mock.calls[0][0].cause).toBe(cause);
	expect(result.current.loadFailed).toBe(false);
});

it("clears previously loaded context when inputs become empty", async () => {
	mockFetch.mockResolvedValue({
		ok: true,
		json: async () => ({
			articleProps: { ref: { path: "A:commit-1/article.md" } },
			catalogProps: { name: "A:commit-1" },
		}),
	});

	const { result, rerender } = renderHook(
		({ articlePath, catalogName }: { articlePath: string; catalogName: string }) =>
			useGetArticleContextData({ articlePath, catalogName }),
		{ initialProps: { articlePath: "A/article.md", catalogName: "A" } },
	);

	await waitFor(() => expect(result.current.isLoading).toBe(false));
	expect(result.current.apiUrlCreator).not.toBeNull();

	rerender({ articlePath: null, catalogName: null });

	await waitFor(() => expect(result.current.isLoading).toBe(true));
	expect(result.current.apiUrlCreator).toBeNull();
	expect(result.current.catalogProps).toBeNull();
});
