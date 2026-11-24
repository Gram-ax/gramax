import { useHomepageLayoutStore } from "@components/HomePage/store/homepageLayoutStore";
import { clearTextBlockResources } from "@components/HomePage/widgets/content/useTextBlockResources";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import initEnterprise from "@ext/enterprise/utils/initEnterprise";
import { renderHook, waitFor } from "@testing-library/react";
import useEnterpriseTokenHandler from "./useEnterpriseTokenHandler";

jest.mock("@components/HomePage/widgets/content/useTextBlockResources", () => ({ clearTextBlockResources: jest.fn() }));

const mockFetch = jest.fn();
const mockRouter: { query: Record<string, string>; pushPath: jest.Mock } = { query: {}, pushPath: jest.fn() };
const mockConf = { isReadOnly: false, enterpriseCloud: { url: "https://org.gramax.test", enabled: true } };
const mockPlatform = { isWeb: true };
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
	workspaces: () => [{ enterpriseCloud: { url: mockConf.enterpriseCloud.url } }],
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({ fetch: (...args) => mockFetch(...args) }));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({ reload: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));
jest.mock("@ext/enterprise/utils/initEnterprise", () => jest.fn());
jest.mock("@ext/enterprise-cloud/utils/initEnterpriseCloud", () => jest.fn());
jest.mock("@ext/enterprise-cloud/utils/needsGesCloudWorkspaceInit", () => ({
	needsGesCloudWorkspaceInit: () => false,
}));
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({ GesCloudApi: jest.fn() }));

describe("Cloud workspace synchronization on startup", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockRouter.query = {};
		mockConf.isReadOnly = false;
		mockConf.enterpriseCloud.enabled = true;
		mockPlatform.isWeb = true;
		mockFetch.mockResolvedValue({ ok: true, json: async () => "workspaceUpdated" });
	});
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
	it("completes a GES sign-in instead of synchronizing the Cloud workspace", () => {
		mockRouter.query = { oneTimeCode: "otc" };
		renderHook(() => useEnterpriseTokenHandler(true));
		expect(initEnterprise).toHaveBeenCalledWith("/add-ges?oneTimeCode=otc", "/clone-ges");
		expect(mockRouter.pushPath).toHaveBeenCalledWith("/");
		expect(mockFetch).not.toHaveBeenCalled();
	});
});
