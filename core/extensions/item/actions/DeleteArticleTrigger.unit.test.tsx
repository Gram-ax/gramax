import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { act, renderHook } from "@testing-library/react";
import { useRemoveItems } from "./DeleteArticleTrigger";

const mockFetch = jest.fn();
const mockPushPath = jest.fn();
const mockEmit = jest.fn();
const mockRefreshPage = jest.fn();

// WebRouter.pushPath reads `this`, so the mock does too: a pushPath taken off the router fails here as it does in the app.
class MockRouter {
	private readonly _push = mockPushPath;

	async pushPath(path: string) {
		this._push(path);
	}
}

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => new MockRouter() }));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { removeItems: () => "item/remove" };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: () => mockRefreshPage() }));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { start: jest.fn(), stop: jest.fn() },
}));
jest.mock("@ext/navigation/NavigationEvents", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { emit: (...args: unknown[]) => mockEmit(...args) },
}));

const item = (path: string) =>
	({ ref: { path }, pathname: `/catalog/-/${path}`, title: path }) as Parameters<
		ReturnType<typeof useRemoveItems>
	>[0][number];

beforeEach(() => {
	jest.clearAllMocks();
	mockFetch.mockResolvedValue({
		ok: true,
		json: async () => ({ redirectPath: "/catalog/-/target", movedFiles: [] }),
	});
});

describe("useRemoveItems", () => {
	it("sends all selected paths in one request and goes straight to the redirect, without re-reading the page", async () => {
		const { result } = renderHook(() => useRemoveItems());
		let removed: boolean;

		await act(async () => {
			removed = await result.current([item("one.md"), item("section/_index.md")]);
		});

		expect(removed).toBe(true);
		expect(mockFetch).toHaveBeenCalledWith(
			"item/remove",
			JSON.stringify({ articlePaths: ["one.md", "section/_index.md"] }),
			MimeTypes.json,
		);
		expect(mockEmit).toHaveBeenCalledTimes(1);
		// A refresh before the redirect re-reads the removed article and draws "article not found" on the way.
		expect(mockRefreshPage).not.toHaveBeenCalled();
		expect(mockPushPath).toHaveBeenCalledWith("/catalog/-/target");
	});

	it("refreshes the page when the open article survives the removal", async () => {
		mockFetch.mockResolvedValue({ ok: true, json: async () => ({ redirectPath: null, movedFiles: [] }) });
		const { result } = renderHook(() => useRemoveItems());

		await act(async () => {
			await result.current([item("one.md")]);
		});

		expect(mockRefreshPage).toHaveBeenCalledTimes(1);
		expect(mockPushPath).not.toHaveBeenCalled();
	});

	it("leaves the navigation to a handler that asked to prevent it", async () => {
		mockEmit.mockImplementation(async (_event: string, { mutable }: { mutable: { preventGoto: boolean } }) => {
			mutable.preventGoto = true;
		});
		const { result } = renderHook(() => useRemoveItems());

		await act(async () => {
			await result.current([item("one.md")]);
		});

		expect(mockRefreshPage).not.toHaveBeenCalled();
		expect(mockPushPath).not.toHaveBeenCalled();
	});
});
