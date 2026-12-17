import FetchService from "@core-ui/ApiServices/FetchService";
import type Url from "@core-ui/ApiServices/Types/Url";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import initEnterpriseCloud from "@ext/enterprise-cloud/utils/initEnterpriseCloud";
import initEnterprise from "./initEnterprise";

jest.mock("@core-ui/ApiServices/FetchService", () => ({ fetch: jest.fn() }));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	addModal: jest.fn(() => "loading"),
	removeModal: jest.fn(),
}));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({ value: [] }));
jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));
jest.mock("@ext/settings/logic/cachedSettingsStore", () => ({
	cachedSettingsStore: { getState: () => ({ set: mockSet }) },
}));
const mockSet = jest.fn();

it("passes the full return address to the catalog clone command", async () => {
	const settings = { source: {}, workspace: { git: { source: { repos: ["team/repo"] } } } } as UserSettings;
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({ ok: true, json: async () => settings } as never);
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({
		ok: true,
		json: async () => ({ cloningTargetName: "repo" }),
	} as never);
	const returnPath = "/team/repo/main/-/article?mode=markdown#раздел";
	expect(await initEnterprise("/add" as unknown as Url, "/clone" as unknown as Url, returnPath)).toEqual({
		userSettings: settings,
		cloningTargetName: "repo",
	});
	expect(FetchService.fetch).toHaveBeenLastCalledWith(
		"/clone",
		JSON.stringify({ ...settings, redirectOnClone: returnPath }),
	);
});

it("preserves the created workspace settings when the clone command fails", async () => {
	const settings = { source: {}, workspace: { webEditorUrl: "https://editor.example" } } as UserSettings;
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({ ok: true, json: async () => settings } as never);
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({ ok: false } as never);
	expect(await initEnterprise("/add" as unknown as Url, "/clone" as unknown as Url, "/article")).toEqual({
		userSettings: settings,
		cloningTargetName: null,
	});
});

it("hydrates the Cloud editor endpoint even when cloning fails", async () => {
	const settings = { source: {}, workspace: { webEditorUrl: "https://editor.example" } } as UserSettings;
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({ ok: true, json: async () => settings } as never);
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({ ok: false } as never);
	await initEnterpriseCloud(null, {
		getAddEnterpriseCloudWorkspaceUrl: () => "/add",
		getCloneEnterpriseCatalogsUrl: () => "/clone",
	} as never);
	expect(mockSet).toHaveBeenCalledWith("services.web-editor.endpoint", settings.workspace.webEditorUrl);
});

it("does not return workspace settings when workspace creation fails", async () => {
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({ ok: false } as never);
	const callsBefore = jest.mocked(FetchService.fetch).mock.calls.length;
	expect(await initEnterprise("/add" as unknown as Url, "/clone" as unknown as Url)).toBeUndefined();
	expect(FetchService.fetch).toHaveBeenCalledTimes(callsBefore + 1);
});

it("skips refreshPage when skipRefresh is enabled", async () => {
	jest.mocked(refreshPage).mockClear();
	const settings = { source: {}, workspace: {} } as UserSettings;
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({ ok: true, json: async () => settings } as never);
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({
		ok: true,
		json: async () => ({ cloningTargetName: "repo" }),
	} as never);
	await initEnterprise("/add" as unknown as Url, "/clone" as unknown as Url, "/article", { skipRefresh: true });
	expect(refreshPage).not.toHaveBeenCalled();
});
