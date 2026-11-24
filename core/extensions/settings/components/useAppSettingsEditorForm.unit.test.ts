import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { act, fireEvent, render, renderHook } from "@testing-library/react";
import { normalizeServices, useAppSettingsEditorForm } from "./useAppSettingsEditorForm";

const mockAgentSecrets = { save: jest.fn(), isDirty: false };
const mockUpdateSettings = jest.fn();

jest.mock("@ext/agent/components/settings/useAgentSecrets", () => ({
	useAgentSecrets: () => mockAgentSecrets,
}));

jest.mock("@ext/settings/logic/hooks", () => ({
	useResetSettings: () => jest.fn(),
	useUpdateSettings: () => mockUpdateSettings,
}));

jest.mock("@core-ui/utils/initGlobalFuncs", () => ({
	refreshPage: jest.fn(),
}));

jest.mock("@ext/loggers/opentelemetry/logLevel", () => ({
	applyLoggingPatch: jest.fn(),
}));

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

// GES states a service it deliberately doesn't use as `{ url: null }`
// (see app/utils/resolveWorkspaceServices.ts) — that sentinel reaches
// `appValues.services` unchanged and must render as a blank field.
describe("normalizeServices", () => {
	it("turns a null endpoint into an empty string", () => {
		expect(normalizeServices({ "git-proxy": { endpoint: null } })).toEqual({
			"git-proxy": { endpoint: "" },
		});
	});

	// A deploy that passes GIT_PROXY_SERVICE_URL=null gets the string "null" in env.js;
	// the git worker and the server read it as "no proxy" (gramax-wasm post.ts, GitServerInfoProvider).
	it.each(["null", "undefined"])("turns an endpoint stated as the string %p into an empty string", (endpoint) => {
		expect(normalizeServices({ "git-proxy": { endpoint } })).toEqual({
			"git-proxy": { endpoint: "" },
		});
	});

	it("turns a missing endpoint into an empty string", () => {
		expect(normalizeServices({ "git-proxy": {} })).toEqual({
			"git-proxy": { endpoint: "" },
		});
	});

	it("leaves a real endpoint untouched", () => {
		expect(normalizeServices({ "git-proxy": { endpoint: "https://develop.gram.ax/git-proxy" } })).toEqual({
			"git-proxy": { endpoint: "https://develop.gram.ax/git-proxy" },
		});
	});

	it("normalizes every service independently", () => {
		expect(
			normalizeServices({
				"git-proxy": { endpoint: null },
				auth: { endpoint: "https://gram.ax/auth/" },
			}),
		).toEqual({
			"git-proxy": { endpoint: "" },
			auth: { endpoint: "https://gram.ax/auth/" },
		});
	});
});

describe("useAppSettingsEditorForm — keys and passwords", () => {
	beforeEach(() => {
		mockAgentSecrets.save.mockReset();
		mockAgentSecrets.isDirty = false;
		mockUpdateSettings.mockReset();
		jest.mocked(refreshPage).mockReset();
	});

	const submit = async () => {
		const { result } = renderHook(() => useAppSettingsEditorForm({}));
		const { container } = render(result.current.renderAppForm(null));
		await act(async () => {
			fireEvent.submit(container.querySelector("form") as HTMLFormElement);
		});
	};

	it("does not persist app settings when keys and passwords fail to save", async () => {
		mockAgentSecrets.save.mockResolvedValue(false);

		await submit();

		expect(mockAgentSecrets.save).toHaveBeenCalledTimes(1);
		expect(refreshPage).not.toHaveBeenCalled();
	});

	it("persists app settings after keys and passwords are saved", async () => {
		mockAgentSecrets.save.mockResolvedValue(true);

		await submit();

		expect(mockAgentSecrets.save).toHaveBeenCalledTimes(1);
		expect(refreshPage).toHaveBeenCalledTimes(1);
	});

	it("treats unsaved keys and passwords as unsaved changes", () => {
		mockAgentSecrets.isDirty = true;

		const { result } = renderHook(() => useAppSettingsEditorForm({}));

		expect(result.current.isDirty).toBe(true);
	});
});
