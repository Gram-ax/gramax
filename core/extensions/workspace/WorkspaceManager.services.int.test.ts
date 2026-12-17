import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ApplicationCache from "@app/cache/ApplicationCache";
import type { AppConfig } from "@app/config/AppConfig";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import FileStructureEventHandlers from "@core/FileStructue/events/FileStuctureEventHandlers";
import OperationRegistry from "@core/Operations/OperationRegistry";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import WorkspaceManager from "@ext/workspace/WorkspaceManager";

const makeWm = () =>
	new WorkspaceManager(
		(path) => MountFileProvider.fromDefault(new Path(path)),
		(fs) => new FileStructureEventHandlers(fs).mount(),
		() => [] as never,
		new RepositoryProvider(null, new OperationRegistry(), new ApplicationCache()),
		{ versioning: { enabled: false }, isReadOnly: true } as AppConfig,
		YamlFileConfig.dummy(),
	);

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "gx-ws-services-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("WorkspaceManager.addWorkspace with init config", () => {
	const init = {
		name: "Test",
		icon: "layers",
		webEditorUrl: "https://web-editor.example",
		services: {
			gitProxy: { url: "https://git-proxy.example" },
			auth: { url: "https://auth.example" },
			diagramRenderer: { url: "https://diagrams.example" },
		},
		enterprise: { gesUrl: "https://ges.example", refreshInterval: 600000 },
	};

	test("folds init services into settings.services and keeps legacy fields", async () => {
		const wm = makeWm();
		const path = await wm.addWorkspace(root, init, true);
		const config = wm.getWorkspaceConfig(path).config.inner();

		expect(config.settings?.services).toEqual({
			"git-proxy": { endpoint: "https://git-proxy.example" },
			auth: { endpoint: "https://auth.example" },
			"diagram-renderer": { endpoint: "https://diagrams.example" },
			"web-editor": { endpoint: "https://web-editor.example" },
		});

		// Legacy shape stays: enterprise config sync still reads/writes it.
		expect(config.services).toEqual(init.services);
		expect(config.webEditorUrl).toBe(init.webEditorUrl);
		expect(config.enterprise?.gesUrl).toBe(init.enterprise.gesUrl);
		expect(config.enterprise?.refreshInterval).toBe(init.enterprise.refreshInterval);
	});

	test("persists folded settings to workspace.yaml on disk", async () => {
		await makeWm().addWorkspace(root, init, true);

		const rereadWm = makeWm();
		const path = await rereadWm.addWorkspace(root);
		const config = rereadWm.getWorkspaceConfig(path).config.inner();

		expect(config.settings?.services?.["git-proxy"]).toEqual({ endpoint: "https://git-proxy.example" });
		expect(config.enterprise?.gesUrl).toBe(init.enterprise.gesUrl);
	});

	test("keeps the tools repository path GES sent, in memory and on disk", async () => {
		const wm = makeWm();
		const path = await wm.addWorkspace(root, { ...init, toolsRepository: "gramax-test/workspace-tools" }, true);

		expect(wm.getWorkspaceConfig(path).config.inner().toolsRepository).toBe("gramax-test/workspace-tools");

		const rereadWm = makeWm();
		const rereadPath = await rereadWm.addWorkspace(root);
		expect(rereadWm.getWorkspaceConfig(rereadPath).config.inner().toolsRepository).toBe(
			"gramax-test/workspace-tools",
		);
	});

	test("keeps the error check levels GES sent, on disk", async () => {
		const wm = makeWm();
		await wm.addWorkspace(root, { ...init, errorCheck: { title: "error" } }, true);

		const rereadWm = makeWm();
		const rereadPath = await rereadWm.addWorkspace(root);
		expect(rereadWm.getWorkspaceConfig(rereadPath).config.inner().errorCheck).toEqual({ title: "error" });
	});
});

test("reopening the current workspace filters installed plugins using its reloaded config", async () => {
	const wm = makeWm();
	const path = await wm.addWorkspace(root, undefined, true);
	await wm.setWorkspace(path);
	const plugin = {
		metadata: { id: "example", name: "Example", version: "1.0.0", entryPoint: "example.js", disabled: false },
		script: "// example",
	};
	await wm.getWorkspaceAssets(path).plugins.addFromConfig(plugin);
	await wm.addWorkspace(path);
	await wm.setWorkspace(path);

	const config = wm.getWorkspaceConfig(path).config;
	const enterprise = config.get("enterprise");
	config.set("enterprise", { ...enterprise, pluginSyncFailures: ["example"] });
	const assets = wm.getWorkspaceAssets(undefined);
	expect((await assets.getPlugins()).plugins).toEqual([]);
	config.set("enterprise", enterprise);
	expect((await assets.getPlugins()).plugins.map(({ metadata }) => metadata.id)).toEqual(["example"]);
});
