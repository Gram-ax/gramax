import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import { renderHook } from "@testing-library/react";
import { createElement, Fragment, type ReactNode } from "react";
import useOnPathnameUpdateBranch from "./useOnPathnameUpdateBranch";

const mockPushPath = jest.fn();

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({
		path: "/gitlab.example.com/group/repo/master/-/folder/article",
		hash: "",
		pushPath: mockPushPath,
		setPreventNextPushRefresh: jest.fn(),
	}),
}));

const mockFetch = jest.fn();
const mockNotify = jest.fn();

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => mockFetch,
}));

jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { notify: (error: unknown) => mockNotify(error) },
}));

const respond = (body: unknown, status = 200) => ({
	ok: status < 300,
	status,
	json: () => Promise.resolve(body),
});

const articleInBranch = (exists: boolean | "lookup-fails" | "not-found") =>
	mockFetch.mockImplementation((url: { toString(): string }) => {
		const value = url.toString();
		if (value.includes("/api/versionControl/branch/get?")) return Promise.resolve(respond({ name: "feature" }));
		if (value.includes("getLinkItemByPath")) {
			if (exists === "lookup-fails") return Promise.reject(new TypeError("Failed to fetch"));
			if (exists === "not-found") return Promise.resolve(respond(null, 404));
			return Promise.resolve(respond(exists ? { pathname: "/repo/folder/article" } : null));
		}
		throw new Error(`unexpected fetch: ${value}`);
	});

const apiUrlCreator = new ApiUrlCreator("/", "repo", "folder/article.md");

const mount = () =>
	renderHook(() => useOnPathnameUpdateBranch(), {
		wrapper: ({ children }: { children: ReactNode }) =>
			createElement(ApiUrlCreatorStoreProvider, {
				value: apiUrlCreator,
				// biome-ignore lint/correctness/noChildrenProp: Provider requires children in its props type
				children: createElement(Fragment, null, children),
			}),
	});

describe("address after a branch update", () => {
	beforeEach(() => {
		mockPushPath.mockClear();
		mockNotify.mockClear();
		mockFetch.mockReset();
	});

	const lookups = () =>
		mockFetch.mock.calls.map(([url]) => url.toString()).filter((u) => u.includes("getLinkItemByPath"));

	test("checkout keeps the article when the new branch has it", async () => {
		articleInBranch(true);
		const { unmount } = mount();

		await BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.Checkout);

		expect(mockPushPath).toHaveBeenCalledWith("gitlab.example.com/group/repo/feature/-/folder/article");
		const [checked] = lookups();
		expect(checked).toContain("catalogName=repo");
		expect(checked).toContain(
			encodeURIComponent(encodeURIComponent("/gitlab.example.com/group/repo/master/-/folder/article")),
		);
		unmount();
	});

	test("checkout opens the catalog root when the new branch has no such article", async () => {
		articleInBranch(false);
		const { unmount } = mount();

		await BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.Checkout);

		expect(mockPushPath).toHaveBeenCalledWith("gitlab.example.com/group/repo/feature/-");
		unmount();
	});

	test.each([
		["fails", "lookup-fails"],
		["answers 404", "not-found"],
	] as const)("checkout silently opens the catalog root when the article lookup %s", async (_, lookup) => {
		articleInBranch(lookup);
		const { unmount } = mount();

		await BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.Checkout);

		expect(mockPushPath).toHaveBeenCalledWith("gitlab.example.com/group/repo/feature/-");
		expect(mockNotify).not.toHaveBeenCalled();
		unmount();
	});

	test("creating a branch keeps the article without a lookup", async () => {
		articleInBranch(false);
		const { unmount } = mount();

		await BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.CheckoutToNewCreatedBranch);

		expect(mockPushPath).toHaveBeenCalledWith("gitlab.example.com/group/repo/feature/-/folder/article");
		expect(lookups()).toHaveLength(0);
		unmount();
	});

	test("discard without a reset leaves the address alone without a lookup", async () => {
		articleInBranch(true);
		const { unmount } = mount();

		await BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.DiscardNoReset);

		expect(mockPushPath).not.toHaveBeenCalled();
		expect(lookups()).toHaveLength(0);
		unmount();
	});
});
