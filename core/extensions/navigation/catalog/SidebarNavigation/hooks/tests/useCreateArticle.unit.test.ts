import { act, renderHook } from "@testing-library/react";
import { navigationTreeStore } from "../../store/navigationTreeStore";
import { useProvideCreateArticle } from "../useCreateArticle";
import { resetNavigationTreeStore } from "./navigationTreeStoreTestUtils";

const mockFetch = jest.fn();
const mockPushPath = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: (url) => mockFetch(url) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { createArticle: (parent?: string) => `article/create?parentPath=${parent ?? ""}` };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));
jest.mock("@core-ui/utils/renameInFlight", () => ({
	whenRenameSettled: () => Promise.resolve(null),
	followRenamedPath: (id: string) => id,
}));
// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
jest.mock("@ext/navigation/NavigationEvents", () => ({ __esModule: true, default: { emit: jest.fn() } }));

const created = (pathname: string) => ({ ok: true, json: () => Promise.resolve({ pathname, refPath: pathname }) });

const deferred = <T>() => {
	let resolve: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});
	return { promise, resolve };
};

beforeEach(() => {
	jest.clearAllMocks();
	resetNavigationTreeStore();
});

describe("useProvideCreateArticle", () => {
	test("clicks while a create is in flight start no new one", async () => {
		renderHook(() => useProvideCreateArticle());
		const createArticle = navigationTreeStore.getState().onCreateArticle;

		const response = deferred<ReturnType<typeof created>>();
		mockFetch.mockReturnValue(response.promise);

		let clicks: Promise<void>[];
		await act(async () => {
			clicks = [createArticle(), createArticle(), createArticle()];
			await Promise.resolve();
		});

		expect(mockFetch).toHaveBeenCalledTimes(1);

		await act(async () => {
			response.resolve(created("prd/untitled"));
			await Promise.all(clicks);
		});

		expect(mockPushPath).toHaveBeenCalledTimes(1);
		expect(mockPushPath).toHaveBeenCalledWith("prd/untitled");
	});

	test("the next click after the answer creates again", async () => {
		renderHook(() => useProvideCreateArticle());
		const createArticle = navigationTreeStore.getState().onCreateArticle;

		mockFetch.mockResolvedValueOnce(created("prd/untitled")).mockResolvedValueOnce(created("prd/untitled-2"));

		await act(() => createArticle());
		await act(() => createArticle());

		expect(mockFetch).toHaveBeenCalledTimes(2);
		expect(mockPushPath).toHaveBeenLastCalledWith("prd/untitled-2");
	});

	test("a failed create does not lock the button", async () => {
		renderHook(() => useProvideCreateArticle());
		const createArticle = navigationTreeStore.getState().onCreateArticle;

		mockFetch.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(created("prd/untitled"));

		await act(() => createArticle().catch(() => {}));
		await act(() => createArticle());

		expect(mockFetch).toHaveBeenCalledTimes(2);
	});
});
