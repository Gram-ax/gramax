import { renderHook } from "@testing-library/react";
import { useClientWorkspacePlugins } from "./useClientWorkspacePlugins";
import { ensureWorkspacePluginsLoaded } from "./WorkspacePluginBootstrap";

jest.mock("./WorkspacePluginBootstrap", () => ({
	ensureWorkspacePluginsLoaded: jest.fn(() => Promise.resolve()),
	resetWorkspacePluginBootstrap: jest.fn(),
}));
jest.mock("@plugins/store", () => ({}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("../components/showPluginCompatibilityToast", () => ({ showPluginCompatibilityToast: jest.fn() }));

const pageProps = { context: { conf: { basePath: "" }, workspace: { current: "ws" } } };

describe("useClientWorkspacePlugins", () => {
	beforeEach(() => jest.mocked(ensureWorkspacePluginsLoaded).mockClear());

	test("loads the workspace plugins on the docportal reader", () => {
		renderHook(() => useClientWorkspacePlugins({ pageProps, platform: "docportal" }));
		expect(ensureWorkspacePluginsLoaded).toHaveBeenCalledTimes(1);
	});

	test("loads nothing on the docportal admin page, which shares the platform", () => {
		renderHook(() => useClientWorkspacePlugins({ pageProps, platform: "docportal", disabled: true }));
		expect(ensureWorkspacePluginsLoaded).not.toHaveBeenCalled();
	});

	test.each(["web", "tauri", "static", "cli"])("loads nothing on %s", (platform) => {
		renderHook(() => useClientWorkspacePlugins({ pageProps, platform }));
		expect(ensureWorkspacePluginsLoaded).not.toHaveBeenCalled();
	});
});
