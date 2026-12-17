import { useHomepageLayoutStore } from "@components/HomePage/store/homepageLayoutStore";
import { clearTextBlockResources } from "@components/HomePage/widgets/content/useTextBlockResources";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { getGesSignInReturnPath, getGesSignInUrl } from "@ext/enterprise/components/SingInOut/utils/getGesSignInUrl";
import { takeGesCloneReturn } from "@ext/enterprise/utils/gesCloneReturn";
import initEnterprise from "@ext/enterprise/utils/initEnterprise";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { act, renderHook, waitFor } from "@testing-library/react";
import useEnterpriseTokenHandler from "./useEnterpriseTokenHandler";

jest.mock("@components/HomePage/widgets/content/useTextBlockResources", () => ({ clearTextBlockResources: jest.fn() }));

const mockFetch = jest.fn();
const mockLandOnClone = jest.fn((_catalogName: string, goHome: () => void) => goHome());
const mockRouter: { query: Record<string, string>; pushPath: jest.Mock } = { query: {}, pushPath: jest.fn() };
const mockConf = { isReadOnly: false, enterpriseCloud: { url: "https://org.gramax.test", enabled: true } };
const mockPlatform = { isWeb: true };
let mockWorkspaces: ClientWorkspaceConfig[];
jest.mock("@components/HomePage/hooks/useCloneLanding", () => () => mockLandOnClone);
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => mockRouter }));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({
		getSyncGesCloudWorkspaceUrl: () => "/sync-cloud",
		getAddEnterpriseWorkspaceUrl: (code: string) => `/add-ges?oneTimeCode=${code}`,
		getCloneEnterpriseCatalogsUrl: () => "/clone-ges",
	}),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	get value() {
		return { conf: mockConf };
	},
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	workspaces: () => mockWorkspaces,
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({ fetch: (...args) => mockFetch(...args) }));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({ reload: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));
jest.mock("@ext/enterprise/utils/initEnterprise", () => jest.fn());
jest.mock("@ext/enterprise-cloud/utils/initEnterpriseCloud", () => jest.fn());
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({ GesCloudApi: jest.fn() }));

beforeEach(() => {
	jest.clearAllMocks();
	mockRouter.query = {};
	mockConf.isReadOnly = false;
	mockConf.enterpriseCloud.enabled = true;
	mockPlatform.isWeb = true;
	mockFetch.mockResolvedValue({ ok: true, json: async () => "workspaceUpdated" });
	mockWorkspaces = [{ name: "Cloud", path: "cloud", enterpriseCloud: { url: mockConf.enterpriseCloud.url } }];
});

const signInReturn = (href: string) => {
	Object.defineProperty(window, "location", { value: { href }, writable: true });
	const login = new URL(getGesSignInUrl("https://ges.example", true));
	const redirect = login.searchParams.get("redirect");
	expect(redirect).not.toMatch(/[?#]|%25[0-9a-f]{2}/i);
	const callback = `${redirect}?oneTimeCode=code&from=${login.searchParams.get("from")}`;
	Object.defineProperty(window, "location", { value: { href: callback }, writable: true });
	mockRouter.query = Object.fromEntries(
		[...new URL(callback).searchParams].map(([key, value]) => [key, decodeURI(value)]),
	);
};

describe("Cloud workspace synchronization on startup", () => {
	it("loads remote changes and refreshes the view", async () => {
		renderHook(() => useEnterpriseTokenHandler(true));
		await waitFor(() => expect(refreshPage).toHaveBeenCalledTimes(1));
		expect(mockFetch).toHaveBeenCalledWith("/sync-cloud");
		expect(SourceDataService.reload).toHaveBeenCalledTimes(1);
		expect(clearTextBlockResources).toHaveBeenCalledTimes(1);
	});
	it("keeps home-page editing off until the sync finishes", async () => {
		let finish!: (response: unknown) => void;
		mockFetch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
		renderHook(() => useEnterpriseTokenHandler(true));
		expect(useHomepageLayoutStore.getState().isCloudSyncing).toBe(true);
		finish({ ok: true, json: async () => "unchanged" });
		await waitFor(() => expect(useHomepageLayoutStore.getState().isCloudSyncing).toBe(false));
	});
	it("does not refresh an unchanged workspace", async () => {
		mockFetch.mockResolvedValue({ ok: true, json: async () => "unchanged" });
		renderHook(() => useEnterpriseTokenHandler(true));
		await waitFor(() => expect(mockFetch).toHaveBeenCalled());
		expect(refreshPage).not.toHaveBeenCalled();
	});
	it.each(["readOnly", "disabled", "laterRender", "desktop"])("does not synchronize for %s", (reason) => {
		mockConf.isReadOnly = reason === "readOnly";
		mockConf.enterpriseCloud.enabled = reason !== "disabled";
		mockPlatform.isWeb = reason !== "desktop";
		renderHook(() => useEnterpriseTokenHandler(reason !== "laterRender"));
		expect(mockFetch).not.toHaveBeenCalled();
	});
});

describe("GES sign-in return", () => {
	beforeEach(() => {
		jest.mocked(initEnterprise).mockResolvedValue({} as Awaited<ReturnType<typeof initEnterprise>>);
	});

	it("does not consume a one-time code after the first page load", async () => {
		signInReturn("https://editor.example/dr/repo/main/-/article?mode=markdown#section");
		await act(async () => {
			renderHook(() => useEnterpriseTokenHandler(false));
		});
		expect(initEnterprise).not.toHaveBeenCalled();
		expect(mockRouter.pushPath).not.toHaveBeenCalled();
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it.each([
		"/dr/repo/main/-/article",
		"/dr/repo/main/-/article?mode=markdown&diff=1",
		"/dr/repo/main/-/article#section",
		"/dr/repo/main/-/article#раздел",
		"/dr/repo/main/-/статья?mode=markdown#итоги",
		"/dr/repo/main/-/article?q=a%26b&x=%23y#h",
		"/dr/repo/main/-/article?q=100%25#h",
		"/dr/repo/main/-/article?tag=first&tag=second&from=search#section",
	])("restores the original destination after initialization: %s", async (path) => {
		signInReturn(`https://editor.example${path}`);
		let finish: (value: Awaited<ReturnType<typeof initEnterprise>>) => void;
		jest.mocked(initEnterprise).mockReturnValue(new Promise((resolve) => (finish = resolve)));
		renderHook(() => useEnterpriseTokenHandler(true));
		expect(mockRouter.pushPath).not.toHaveBeenCalled();
		await act(async () => finish({} as Awaited<ReturnType<typeof initEnterprise>>));
		const expected = new URL(path, "https://editor.example");
		expect(mockRouter.pushPath).toHaveBeenCalledWith(
			`${expected.pathname}${expected.search}${expected.hash}`,
			undefined,
			{
				replace: true,
			},
		);
	});

	it.each([false, true])(
		"handles a GES return before Cloud initialization or sync (workspace exists: %s)",
		async (exists) => {
			if (!exists) mockWorkspaces = [];
			signInReturn("https://editor.example/dr/repo/main/-/article?mode=markdown#section");
			await act(async () => {
				renderHook(() => useEnterpriseTokenHandler(true));
			});
			expect(initEnterprise).toHaveBeenCalledWith(
				"/add-ges?oneTimeCode=code",
				"/clone-ges",
				"/dr/repo/main/-/article?mode=markdown#section",
				{ skipRefresh: true },
			);
			expect(mockRouter.pushPath).toHaveBeenCalledWith(
				"/dr/repo/main/-/article?mode=markdown#section",
				undefined,
				{
					replace: true,
				},
			);
			expect(mockFetch).not.toHaveBeenCalled();
			expect(GesCloudApi).not.toHaveBeenCalled();
		},
	);

	it("returns home when workspace initialization fails", async () => {
		signInReturn("https://editor.example/dr/repo/main/-/article");
		jest.mocked(initEnterprise).mockResolvedValue(undefined);
		await act(async () => {
			renderHook(() => useEnterpriseTokenHandler(true));
		});
		expect(mockRouter.pushPath).toHaveBeenCalledWith("/", undefined, { replace: true });
	});

	it("opens home while the linked catalog is automatically cloned by GES", async () => {
		const path = "/dr/repo/main/-/article?mode=markdown#section";
		signInReturn(`https://editor.example${path}`);
		jest.mocked(initEnterprise).mockResolvedValue({
			userSettings: { workspace: { git: { source: { repos: ["dr/repo", "dr/other"] } } } },
			cloningTargetName: "repo",
		} as Awaited<ReturnType<typeof initEnterprise>>);
		await act(async () => {
			renderHook(() => useEnterpriseTokenHandler(true));
		});
		expect(initEnterprise).toHaveBeenCalledWith("/add-ges?oneTimeCode=code", "/clone-ges", path, {
			skipRefresh: true,
		});
		expect(mockLandOnClone).toHaveBeenCalledWith("repo", expect.any(Function), { replace: true });
		expect(mockRouter.pushPath).toHaveBeenCalledWith("/", undefined, { replace: true });
		expect(takeGesCloneReturn([{ name: "repo", status: "ready" }])).toBe(path);
	});

	it("opens the article when a catalog from the auto-clone list is already loaded", async () => {
		const path = "/dr/repo/main/-/article?mode=markdown#section";
		signInReturn(`https://editor.example${path}`);
		jest.mocked(initEnterprise).mockResolvedValue({
			userSettings: { workspace: { git: { source: { repos: ["dr/repo", "dr/other"] } } } },
			cloningTargetName: null,
		} as Awaited<ReturnType<typeof initEnterprise>>);
		await act(async () => {
			renderHook(() => useEnterpriseTokenHandler(true));
		});
		expect(mockRouter.pushPath).toHaveBeenCalledWith(path, undefined, { replace: true });
	});

	it.each(["https://evil.example/x", "//evil.example/x", "/\\evil.example", "/another/catalog", "/\t/evil.example"])(
		"ignores a return path that does not belong to this page: %s",
		(from) => {
			const callback = new URL("https://editor.example/dr/repo/main/-/article?oneTimeCode=code");
			callback.searchParams.set("from", from);
			expect(getGesSignInReturnPath(callback.href)).toBe(callback.pathname);
		},
	);

	it("uses the pathname when from is absent", () => {
		expect(getGesSignInReturnPath("https://editor.example/dr/repo/main/-/article?oneTimeCode=code")).toBe(
			"/dr/repo/main/-/article",
		);
	});

	it("keeps the desktop callback address unchanged", () => {
		const redirect = encodeURIComponent("http://localhost:52054");
		expect(getGesSignInUrl("https://ges.example", false)).toBe(
			`https://ges.example/sso/login?redirect=${redirect}&from=${redirect}`,
		);
	});
});
