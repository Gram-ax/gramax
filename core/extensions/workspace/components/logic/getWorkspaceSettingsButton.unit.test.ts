import { EnterpriseAuthResult } from "@ext/enterprise/types/EnterpriseAuthResult";
import { getWorkspaceSettingsButton } from "./getWorkspaceSettingsButton";

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

const gesUrl = "https://ges.example";

describe("workspace settings button", () => {
	it("is an active gear when GES lets the user change the space", () => {
		expect(getWorkspaceSettingsButton(EnterpriseAuthResult.Permitted, gesUrl)).toEqual({
			icon: "settings",
			disabled: false,
			tooltip: undefined,
		});
	});

	it("is absent when GES forbids changing the space", () => {
		expect(getWorkspaceSettingsButton(EnterpriseAuthResult.Forbidden, gesUrl).icon).toBeUndefined();
	});

	it("is an inactive gear with a retry hint when GES did not answer", () => {
		expect(getWorkspaceSettingsButton(EnterpriseAuthResult.Error, gesUrl)).toEqual({
			icon: "settings",
			disabled: true,
			tooltip: "enterprise.edit-workspace.error-get-edit-info",
		});
	});

	it("shows a loader while GES is asked", () => {
		expect(getWorkspaceSettingsButton(EnterpriseAuthResult.Loading, gesUrl)).toEqual({
			icon: "loader",
			disabled: false,
			tooltip: undefined,
		});
	});

	it("keeps the settings gear inactive before starting a GES request", () => {
		expect(getWorkspaceSettingsButton(undefined, gesUrl)).toEqual({
			icon: "settings",
			disabled: true,
			tooltip: undefined,
		});
	});

	it("is an active gear for a space without GES", () => {
		const button = getWorkspaceSettingsButton(EnterpriseAuthResult.Error);
		expect(button.icon).toBe("settings");
		expect(button.disabled).toBe(false);
	});
});
