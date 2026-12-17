import { revisionCatalogStore } from "@ext/git/actions/Revisions/logic/store/RevisionCatalogStore";
import { act, renderHook, waitFor } from "@testing-library/react";
import { clearRevisionBarCacheForTests, useRevisionBarInfo } from "./useRevisionBarInfo";

let mockIsRevision = true;
let mockRouter: { path: string; query: Record<string, string | undefined> } | null = {
	path: "/gitlab.example.com/group/repo/master/repo:commit-fee525e1ced9f181e9cd0624d77511e7b81b01cc/article",
	query: {},
};
const mockGotoRevision = jest.fn();
const mockFetch = jest.fn();
const mockApiUrlCreator = {
	getVersionControlRevisionsUrl: jest.fn((from?: string, depth?: number) => `/revisions?from=${from}&depth=${depth}`),
};

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => mockRouter }));
jest.mock("@core-ui/ApiServices/FetchService", () =>
	Object.defineProperty({ default: { fetch: (...args: unknown[]) => mockFetch(...args) } }, "__esModule", {
		value: true,
	}),
);
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApiUrlCreator,
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: { name: string } }) => unknown) =>
		selector({ data: { name: "repo:commit-fee525e1ced9f181e9cd0624d77511e7b81b01cc" } }),
}));
jest.mock("@ext/git/actions/Revisions/logic/hooks/useIsRevision", () => ({
	useIsRevision: () => mockIsRevision,
}));
jest.mock("@ext/git/actions/Revisions/logic/hooks/useGotoRevision", () => ({
	useGotoRevision: () => mockGotoRevision,
}));

const OID_OLD = "a".repeat(40);
const OID_NEW = "b".repeat(40);
const OID_SINGLE = "fee525e1ced9f181e9cd0624d77511e7b81b01cc";

describe("useRevisionBarInfo", () => {
	beforeEach(() => {
		clearRevisionBarCacheForTests();
		revisionCatalogStore.getState().reset();
		mockIsRevision = true;
		mockRouter = {
			path: `/gitlab.example.com/group/repo/master/repo:commit-${OID_SINGLE}/article`,
			query: {},
		};
		mockGotoRevision.mockClear();
		mockFetch.mockReset();
	});

	it("returns null outside revision mode", () => {
		mockIsRevision = false;
		const { result } = renderHook(() => useRevisionBarInfo());
		expect(result.current).toBeNull();
	});

	it("returns null safely when router is null", () => {
		mockRouter = null;
		const { result } = renderHook(() => useRevisionBarInfo());
		expect(result.current).toBeNull();
	});

	it("reads author and timestamp directly from RevisionCatalogStore without fetching", () => {
		revisionCatalogStore.getState().setRevisions([
			{
				oid: OID_SINGLE,
				author: { name: "Nikita Voronov", email: "nikita@example.com" },
				timestamp: 1764234000000,
				summary: "Update",
				parents: [],
				stat: { added: 1, deleted: 0 },
			},
		]);

		const { result } = renderHook(() => useRevisionBarInfo());

		expect(result.current?.info).toEqual({
			kind: "commit",
			oid: OID_SINGLE,
			authorName: "Nikita Voronov",
			timestamp: 1764234000000,
		});
		expect(mockFetch).not.toHaveBeenCalled();

		act(() => result.current?.onExit());
		expect(mockGotoRevision).toHaveBeenCalledWith("HEAD");
	});

	it("fetches commit metadata when absent from the store", async () => {
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => ({
				data: [
					{
						oid: OID_SINGLE,
						author: { name: "Anna Petrova", email: "anna@example.com" },
						timestamp: 1764200000000,
						summary: "Fix",
						parents: [],
						stat: { added: 2, deleted: 1 },
					},
				],
			}),
		});

		const { result } = renderHook(() => useRevisionBarInfo());

		await waitFor(() =>
			expect(result.current?.info).toEqual({
				kind: "commit",
				oid: OID_SINGLE,
				authorName: "Anna Petrova",
				timestamp: 1764200000000,
			}),
		);
	});

	it("returns compare dates from RevisionCatalogStore for dif scope", () => {
		mockRouter = {
			path: `/gitlab.example.com/group/repo/master/repo:dif-${OID_OLD}-${OID_NEW}/article`,
			query: {},
		};
		revisionCatalogStore.getState().setRevisionsCompare({
			from: {
				oid: OID_OLD,
				author: { name: "A", email: "a@example.com" },
				timestamp: 1764000000000,
				summary: "Old",
				parents: [],
				stat: { added: 0, deleted: 0 },
			},
			to: {
				oid: OID_NEW,
				author: { name: "B", email: "b@example.com" },
				timestamp: 1764200000000,
				summary: "New",
				parents: [],
				stat: { added: 0, deleted: 0 },
			},
		});

		const { result } = renderHook(() => useRevisionBarInfo());

		expect(result.current?.info).toEqual({
			kind: "compare",
			oldOid: OID_OLD,
			newOid: OID_NEW,
			oldTimestamp: 1764000000000,
			newTimestamp: 1764200000000,
		});
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it("passes notifyError=false, handles rejection, and caches misses across rerenders", async () => {
		mockFetch.mockRejectedValueOnce(new Error("offline"));

		const { result, rerender } = renderHook(() => useRevisionBarInfo());

		await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
		expect(mockFetch.mock.calls[0]?.[4]).toBe(false);
		expect(result.current?.info).toEqual({
			kind: "commit",
			oid: OID_SINGLE,
			authorName: undefined,
			timestamp: undefined,
		});

		rerender();
		await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
	});

	it("deduplicates identical oids in compare scope", async () => {
		mockRouter = {
			path: `/gitlab.example.com/group/repo/master/repo:dif-${OID_SINGLE}-${OID_SINGLE}/article`,
			query: {},
		};
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => ({
				data: [
					{
						oid: OID_SINGLE,
						author: { name: "Nikita", email: "n@example.com" },
						timestamp: 1764200000000,
						summary: "Same",
						parents: [],
						stat: { added: 0, deleted: 0 },
					},
				],
			}),
		});

		const { result } = renderHook(() => useRevisionBarInfo());

		await waitFor(() => expect(result.current?.info).toMatchObject({ oldTimestamp: 1764200000000 }));
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});
});
