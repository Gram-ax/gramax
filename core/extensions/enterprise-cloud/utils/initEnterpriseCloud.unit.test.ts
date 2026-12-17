import initEnterprise from "@ext/enterprise/utils/initEnterprise";
import initEnterpriseCloud from "./initEnterpriseCloud";

jest.mock("@ext/enterprise/utils/initEnterprise", () => jest.fn());
jest.mock("@ext/settings/logic/cachedSettingsStore", () => ({
	cachedSettingsStore: { getState: () => ({ set: mockSet }) },
}));
const mockSet = jest.fn();

it("hydrates the Cloud editor endpoint from the initialization result", async () => {
	jest.mocked(initEnterprise).mockResolvedValue({
		userSettings: { workspace: { webEditorUrl: "https://editor.example" } },
		cloningTargetName: null,
	} as Awaited<ReturnType<typeof initEnterprise>>);
	await initEnterpriseCloud(null, {
		getAddEnterpriseCloudWorkspaceUrl: () => "/add",
		getCloneEnterpriseCatalogsUrl: () => "/clone",
	} as never);
	expect(mockSet).toHaveBeenCalledWith("services.web-editor.endpoint", "https://editor.example");
});
