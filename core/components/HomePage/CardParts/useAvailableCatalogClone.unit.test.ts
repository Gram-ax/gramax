import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { toManagedStoragePathname } from "@ext/enterprise/pathname/toManagedStoragePathname";
import type { UseCloneRepoProps } from "@ext/git/actions/Clone/logic/useCloneRepo";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { act, renderHook } from "@testing-library/react";
import useAvailableCatalogClone from "./useAvailableCatalogClone";

const mockUseCloneRepo = jest.fn<{ startClone: () => Promise<void> }, [UseCloneRepoProps]>();
let mockPlatform = { isWeb: false, isTauri: false, isDocportal: false };
const mockPageDataContext = { conf: { isReadOnly: false, enterpriseCloud: {} } };
const gesSourceDatas = [
	{ sourceType: "GitLab", domain: "demo-release-app.gram.ax" },
	{ sourceType: "GitLab", domain: "org01.cloud.gram.ax" },
];
let mockSourceDatas = gesSourceDatas;
const mockWorkspace: { enterprise: { gesUrl?: string }; enterpriseCloud?: { url: string } } = {
	enterprise: { gesUrl: "https://demo-release-app.gram.ax" },
};

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	get value() {
		return mockPageDataContext;
	},
}));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	get value() {
		return mockSourceDatas;
	},
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	current: () => mockWorkspace,
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@ext/git/actions/Clone/logic/useCloneRepo", () => ({
	useCloneRepo: (props: UseCloneRepoProps) => mockUseCloneRepo(props),
}));
jest.mock("@ext/git/actions/Clone/components/CloneModal", () => () => null);

const link = { name: "editor", repo: "gramax-test/editor", branch: "master", status: "not-loaded" } as CatalogLink;

const renderExistingCatalogPath = (catalogLink = link) => {
	renderHook(() => useAvailableCatalogClone(catalogLink));
	return mockUseCloneRepo.mock.lastCall[0].existingCatalogPath;
};

// What the server gives the home page card of the loaded catalog: `BaseCatalog.getPathname` resolved by
// `ManagedStoragePathnameResolver` for a GES workspace.
const homeCardPathname = (
	workspace: Parameters<typeof toManagedStoragePathname>[0],
	serverUrl: string,
	catalogLink: CatalogLink,
) => {
	const sourceName = new URL(serverUrl).host;
	const pathname = RouterPathProvider.getPathname({
		sourceName,
		group: catalogLink.repo.split("/").slice(0, -1).join("/"),
		repo: catalogLink.name,
		refname: catalogLink.branch,
		catalogName: catalogLink.name,
	}).value;
	return toManagedStoragePathname(workspace, sourceName, pathname);
};

describe("useAvailableCatalogClone resolves the path for an existing catalog", () => {
	beforeEach(() => {
		mockUseCloneRepo.mockReset().mockReturnValue({ startClone: jest.fn() });
		mockPageDataContext.conf.enterpriseCloud = {};
		mockSourceDatas = gesSourceDatas;
		mockWorkspace.enterprise.gesUrl = "https://demo-release-app.gram.ax";
		mockWorkspace.enterpriseCloud = undefined;
	});

	test("reports starting a managed clone so its confirmation can be dismissed", () => {
		const { result } = renderHook(() => useAvailableCatalogClone(link));
		expect(result.current.start()).toBe(true);
		expect(mockUseCloneRepo.mock.results[0].value.startClone).toHaveBeenCalledTimes(1);
	});

	test("keeps the manual clone form when the managed source is missing", () => {
		mockSourceDatas = [];
		const { result } = renderHook(() => useAvailableCatalogClone(link));
		act(() => expect(result.current.start()).toBe(false));
		expect(result.current.fallback).not.toBeNull();
		expect(mockUseCloneRepo.mock.results[0].value.startClone).not.toHaveBeenCalled();
	});

	test("on the portal it resolves the catalog by its name, as the portal home page links it", () => {
		mockPlatform = { isWeb: false, isTauri: false, isDocportal: true };
		mockPageDataContext.conf.isReadOnly = true;

		expect(renderExistingCatalogPath()).toBe("/editor");
	});

	test("in the editor it opens the catalog by the short pathname its home page card leads to", () => {
		mockPlatform = { isWeb: true, isTauri: false, isDocportal: false };
		mockPageDataContext.conf.isReadOnly = false;

		const redirect = renderExistingCatalogPath();

		expect(redirect).toBe("gramax-test/editor/master/-");
		expect(redirect).toBe(homeCardPathname(mockWorkspace, "https://demo-release-app.gram.ax", link));
	});

	test("in the editor a catalog of a nested group on a non-default branch opens as its home page card", () => {
		mockPlatform = { isWeb: false, isTauri: true, isDocportal: false };
		mockPageDataContext.conf.isReadOnly = false;
		const nested = { ...link, name: "handbook", repo: "team/docs/handbook", branch: "release/1.0" } as CatalogLink;

		const redirect = renderExistingCatalogPath(nested);

		expect(redirect).toBe("team%2Fdocs/handbook/release%2F1.0/-");
		expect(redirect).toBe(homeCardPathname(mockWorkspace, "https://demo-release-app.gram.ax", nested));
	});

	test("in the editor a catalog without a branch keeps the full repository path", () => {
		mockPlatform = { isWeb: true, isTauri: false, isDocportal: false };
		mockPageDataContext.conf.isReadOnly = false;

		expect(renderExistingCatalogPath({ ...link, branch: undefined } as CatalogLink)).toBe(
			"demo-release-app.gram.ax/gramax-test/editor/-/-",
		);
	});

	test("in GES Cloud mode it clones through the organization's domain and opens the short pathname", () => {
		mockPlatform = { isWeb: true, isTauri: false, isDocportal: false };
		mockPageDataContext.conf.isReadOnly = false;
		mockPageDataContext.conf.enterpriseCloud = { url: "https://org01.cloud.gram.ax", enabled: true };
		mockWorkspace.enterprise.gesUrl = undefined;
		mockWorkspace.enterpriseCloud = { url: "https://org01.cloud.gram.ax" };

		const redirect = renderExistingCatalogPath();

		expect(mockUseCloneRepo.mock.lastCall[0].storageData.source).toMatchObject({ domain: "org01.cloud.gram.ax" });
		expect(redirect).toBe("gramax-test/editor/master/-");
		expect(redirect).toBe(homeCardPathname(mockWorkspace, "https://org01.cloud.gram.ax", link));
	});

	test("in a GES workspace a GES Cloud source enabled only in the app keeps the full repository path, as its card", () => {
		mockPlatform = { isWeb: true, isTauri: false, isDocportal: false };
		mockPageDataContext.conf.isReadOnly = false;
		mockPageDataContext.conf.enterpriseCloud = { url: "https://org01.cloud.gram.ax", enabled: true };

		const redirect = renderExistingCatalogPath();

		expect(redirect).toBe("org01.cloud.gram.ax/gramax-test/editor/master/-");
		expect(redirect).toBe(homeCardPathname(mockWorkspace, "https://org01.cloud.gram.ax", link));
	});

	test("in a workspace without GES or GES Cloud the hook has no source to clone from and builds no pathname", () => {
		mockPlatform = { isWeb: true, isTauri: false, isDocportal: false };
		mockPageDataContext.conf.isReadOnly = false;
		mockWorkspace.enterprise.gesUrl = undefined;

		expect(renderExistingCatalogPath()).toBeUndefined();
		expect(mockUseCloneRepo.mock.lastCall[0].storageData).toBeUndefined();
	});

	test("in the editor a source that is not the workspace's GES or GES Cloud keeps the full repository path", () => {
		mockPlatform = { isWeb: true, isTauri: false, isDocportal: false };
		mockPageDataContext.conf.isReadOnly = false;
		// `getEnterpriseSourceData` matches a source whose domain is a part of the GES URL.
		mockSourceDatas = [{ sourceType: "GitLab", domain: "release-app.gram.ax" }];

		expect(renderExistingCatalogPath()).toBe("release-app.gram.ax/gramax-test/editor/master/-");
	});
});
