import type Application from "@app/types/Application";
import updateSetting from "./updateSetting";

type UpdateSettingArgs = Parameters<typeof updateSetting.do>[0];
type MockWorkspaceConfig = {
	inner: () => Record<string, unknown>;
	get: (key: string) => Record<string, unknown>;
};
type MockApp = {
	conf: Pick<Application["conf"], "isReadOnly">;
	wm: {
		current: () => {
			path: () => string;
			yaml: () => Pick<MockWorkspaceConfig, "get">;
		};
		maybeCurrent: () => { path: () => string };
		getWorkspaceConfig: (path: string) => { config: MockWorkspaceConfig } | undefined;
	};
	settings: {
		appStore: object;
		setBatch: jest.Mock;
	};
};

describe("updateSetting command", () => {
	let mockApp: MockApp;
	let workspaceConfigs: Record<string, { config: MockWorkspaceConfig }>;

	const runUpdateSetting = (
		settings: UpdateSettingArgs["settings"],
		level: UpdateSettingArgs["level"],
		workspacePath?: UpdateSettingArgs["workspacePath"],
	) => {
		Reflect.set(updateSetting, "_app", mockApp);

		return updateSetting.do({
			ctx: null as unknown as UpdateSettingArgs["ctx"],
			settings,
			level,
			workspacePath,
		});
	};

	beforeEach(() => {
		workspaceConfigs = {
			"/plain": { config: { inner: () => ({ name: "Plain" }), get: () => ({ owner: "/plain" }) } },
			"/ges": {
				config: {
					inner: () => ({ name: "Ges", enterprise: { gesUrl: "https://ges.example" } }),
					get: () => ({ owner: "/ges" }),
				},
			},
		};
		mockApp = {
			conf: { isReadOnly: false },
			wm: {
				current: () => ({
					path: () => "/current",
					yaml: () => ({ get: () => ({ owner: "/current" }) }),
				}),
				maybeCurrent: () => ({ path: () => "/current" }),
				getWorkspaceConfig: (path: string) => workspaceConfigs[path],
			},
			settings: {
				appStore: {},
				setBatch: jest.fn(),
			},
		};
	});

	it("accepts any key when not in read-only mode", async () => {
		await runUpdateSetting({ "services.git-proxy": "https://new-proxy.com" }, "app");

		expect(mockApp.settings.setBatch).toHaveBeenCalledWith(
			mockApp.settings.appStore,
			expect.anything(),
			expect.objectContaining({ "services.git-proxy": "https://new-proxy.com" }),
		);
	});

	it("rejects fixed keys when in read-only mode", async () => {
		mockApp.conf.isReadOnly = true;

		await expect(runUpdateSetting({ "services.git-proxy": "https://new-proxy.com" }, "app")).rejects.toThrow(
			/Settings keys not client-writable/,
		);

		expect(mockApp.settings.setBatch).not.toHaveBeenCalled();
	});

	it("accepts overridable keys when in read-only mode", async () => {
		mockApp.conf.isReadOnly = true;

		await runUpdateSetting({ "general.language": "ru" }, "app");

		expect(mockApp.settings.setBatch).toHaveBeenCalledWith(
			mockApp.settings.appStore,
			expect.anything(),
			expect.objectContaining({ "general.language": "ru" }),
		);
	});

	it("writes to the workspace named by workspacePath", async () => {
		await runUpdateSetting({ "general.language": "ru" }, "workspace", "/plain");

		expect(mockApp.settings.setBatch).toHaveBeenCalledTimes(1);
		const [store] = mockApp.settings.setBatch.mock.calls[0];
		expect(store.read()).toEqual({ owner: "/plain" });
	});

	it("rejects an unknown workspacePath", async () => {
		await expect(runUpdateSetting({ "general.language": "ru" }, "workspace", "/missing")).rejects.toThrow(
			/There is no workspace with path/,
		);

		expect(mockApp.settings.setBatch).not.toHaveBeenCalled();
	});

	it("rejects a GES-managed workspace addressed by path", async () => {
		await expect(runUpdateSetting({ "general.language": "ru" }, "workspace", "/ges")).rejects.toThrow(
			/is managed by GES/,
		);

		expect(mockApp.settings.setBatch).not.toHaveBeenCalled();
	});
});
