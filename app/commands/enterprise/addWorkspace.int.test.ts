import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ApplicationCache from "@app/cache/ApplicationCache";
import { getConfig } from "@app/config/AppConfig";
import type Application from "@app/types/Application";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import FileStructureEventHandlers from "@core/FileStructue/events/FileStuctureEventHandlers";
import OperationRegistry from "@core/Operations/OperationRegistry";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import EnterpriseManager from "@ext/enterprise/EnterpriseManager";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import WorkspaceManager from "@ext/workspace/WorkspaceManager";
import yaml from "js-yaml";
import createWorkspace from "../workspace/create";
import editWorkspace from "../workspace/edit";
import addWorkspace from "./addWorkspace";

test("signing in at a new GES updates a workspace left on disk after logout", async () => {
	const root = mkdtempSync(join(tmpdir(), "gx-sign-in-ges-url-"));
	const oldGesUrl = "https://old-ges.example";
	const gesUrl = "https://editor.example";
	const workspaceId = "test";
	const workspacePath = join(root, workspaceId);
	mkdirSync(workspacePath);
	const file = join(workspacePath, "workspace.yaml");
	writeFileSync(file, yaml.dump({ name: "Test", enterprise: { gesUrl: oldGesUrl, refreshInterval: 42 } }));

	const config = getConfig();
	const wm = new WorkspaceManager(
		(path) => MountFileProvider.fromDefault(new Path(path)),
		(fs) => new FileStructureEventHandlers(fs).mount(),
		() => [] as never,
		new RepositoryProvider(config, new OperationRegistry(), new ApplicationCache()),
		{ ...config, paths: { ...config.paths, default: new Path(join(root, "default")) } },
		YamlFileConfig.dummy(),
	);
	const settings = {
		workspace: { id: workspaceId, name: "Test" },
		source: { userEmail: "editor@test.com", userName: "Editor", token: "token" },
	} as UserSettings;
	const app = {
		wm,
		em: new EnterpriseManager({ gesUrl }),
		amp: { current: () => ({ setUser: jest.fn() }) },
	} as unknown as Application;
	const commands = {
		workspace: { create: createWorkspace, edit: editWorkspace },
		storage: { sourceData: { setSourceData: { do: jest.fn() } } },
		ai: { server: { removeAiData: { do: jest.fn() } } },
	};
	for (const command of [addWorkspace, createWorkspace, editWorkspace]) {
		Reflect.set(command, "_app", app);
		Reflect.set(command, "_commands", commands);
	}
	jest.spyOn(EnterpriseApi.prototype, "getToken").mockResolvedValue({ data: "token" });
	jest.spyOn(EnterpriseApi.prototype, "getUserSettings").mockResolvedValue({ data: settings });
	jest.spyOn(EnterpriseApi.prototype, "getClientWorkspace").mockResolvedValue(undefined);

	try {
		// Logging out keeps the directory but removes its entry from the workspace list.
		expect(wm.workspaces()).toEqual([]);

		await addWorkspace.do({ ctx: { cookie: null } as never, oneTimeCode: "code" });

		const onDisk = yaml.load(readFileSync(file, "utf-8")) as WorkspaceConfig;
		expect(onDisk.enterprise).toMatchObject({ gesUrl, refreshInterval: 42 });
		expect(wm.getWorkspaceConfig(workspacePath).config.inner().enterprise?.gesUrl).toBe(gesUrl);
	} finally {
		jest.restoreAllMocks();
		rmSync(root, { recursive: true, force: true });
	}
});
