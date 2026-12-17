/**
 * @jest-environment node
 */

import getPlugins from "@app/commands/workspace/assets/plugins/getPlugins";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { XxHash } from "@core/Hash/Hasher";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import WorkspaceAssets from "@ext/workspace/WorkspaceAssets";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { PluginsAsset } from "@plugins/core/PluginsAsset";
import type { PluginConfig } from "@plugins/types";
import { EnterpriseWorkspace } from "../../../../core/extensions/enterprise/EnterpriseWorkspace";
import { XxHash as ServerXxHash } from "../../../../services/core/Logic/utils/Hasher";
import GetClientWorkspace from "../../../../services/target/enterprise/src/enterprise/services/config/GetWorkspaceConfig";

let mockServerMode = true;
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	isServerMode: () => mockServerMode,
}));

const TOOLS = "gramax-test/workspace-tools";

const serverWorkspace = (toolsRepository?: string) => ({
	name: "Workspace",
	webEditorUrl: "https://editor.example",
	services: { auth: { url: "https://ges.example/auth" }, gitProxy: { url: null } },
	layout: { items: [{ type: "catalog", name: "guide" }] },
	style: { css: "body {}", logo: "<svg>light</svg>", logoDark: null },
	plugins: [] as PluginConfig[],
	wordTemplates: [],
	pdfTemplates: [],
	modules: { quiz: true },
	git: { lfs: { patterns: ["*.png"] } },
	toolsRepository,
});

const createAssets = () => {
	let css: string | null = null;
	const logos: Record<string, string | null> = { light: null, dark: null };
	const templates = { list: async () => [], getContent: async () => undefined, add: jest.fn(), delete: jest.fn() };
	return {
		style: {
			getContent: async () => css,
			setContent: async (value: string) => {
				css = value;
			},
			delete: async () => {
				css = null;
			},
		},
		logo: {
			getAll: async () => ({ ...logos }),
			set: async (theme: string, value: string) => {
				logos[theme] = value;
			},
			delete: async (theme: string) => {
				logos[theme] = null;
			},
		},
		wordTemplates: templates,
		pdfTemplates: templates,
		plugins: { getAll: async () => ({ plugins: [] }), sync: jest.fn() },
	};
};

const setup = () => {
	let workspace = serverWorkspace(TOOLS);
	let synonyms: string[][] = [];
	let errorCheck: Record<string, string> = {};
	const service = new GetClientWorkspace(
		{
			getWorkspace: async () => workspace,
			getErrorCheck: async () => errorCheck,
			getSynonyms: async () => ({ groups: synonyms }),
			getWorkspaceWidgets: async () => [],
			widgetResourcesEnabled: async () => false,
		} as never,
		{
			repository: async () => workspace.toolsRepository,
		},
	);
	const statuses: number[] = [];

	jest.spyOn(global, "fetch").mockImplementation(async (input) => {
		const query = Object.fromEntries(new URL(input.toString()).searchParams);
		let status = 200;
		let body: unknown;
		await service.execute(
			{ query } as never,
			{
				json: (value: unknown) => {
					body = value;
				},
				sendStatus: (code: number) => {
					status = code;
				},
				setHeader: () => {},
			} as never,
		);
		statuses.push(status);
		if (status !== 200) return new Response(null, { status });
		return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
	});

	const config = YamlFileConfig.dummy<WorkspaceConfig>();
	config.update({ name: "Workspace", enterprise: { gesUrl: "https://ges.example", lastUpdateDate: 0 } });
	const emit = jest.fn();
	const client = Object.create(EnterpriseWorkspace.prototype) as EnterpriseWorkspace;
	Reflect.set(client, "_config", config);
	Reflect.set(client, "_assets", createAssets());
	Reflect.set(client, "_events", { emit });
	Reflect.set(client, "_searchSynonyms", []);

	return {
		client,
		config,
		emit,
		statuses,
		setServerTools: (toolsRepository?: string) => {
			workspace = serverWorkspace(toolsRepository);
		},
		setServerErrorCheck: (levels: Record<string, string>) => {
			errorCheck = levels;
		},
		setServerSynonyms: (groups: string[][]) => {
			synonyms = groups;
		},
		setServerTemplates: (wordTemplates: { title: string; bufferBase64: string }[]) => {
			workspace = { ...serverWorkspace(TOOLS), wordTemplates };
		},
		setServerPlugins: (plugins: PluginConfig[]) => {
			workspace = { ...serverWorkspace(TOOLS), plugins };
		},
	};
};

describe("EnterpriseWorkspace: tools repository from GES", () => {
	beforeAll(async () => {
		await XxHash.init();
		await ServerXxHash.init();
	});

	afterEach(() => {
		jest.restoreAllMocks();
		mockServerMode = true;
	});

	test("applies the config and says it changed though a template cannot be written", async () => {
		const { client, config, emit, setServerTemplates } = setup();
		setServerTemplates([{ title: "letter.docx", bufferBase64: Buffer.from("letter").toString("base64") }]);
		Reflect.get(client, "_assets").wordTemplates.add.mockRejectedValue(new Error("No space left on device"));

		await expect(client.config(true)).resolves.toMatchObject({ toolsRepository: TOOLS });

		expect(config.get("toolsRepository")).toBe(TOOLS);
		expect(emit).toHaveBeenCalledWith("config-updated", {});
	});

	test("applies the config after the successful plugins finish writing when another write fails", async () => {
		const { client, config, emit, setServerPlugins } = setup();
		setServerPlugins(
			["broken", "slow"].map((id) => ({
				metadata: { id, name: id, version: "1.0.0", entryPoint: `${id}.js`, disabled: false },
				script: `// ${id}`,
			})),
		);
		let startWrite: () => void;
		const writeStarted = new Promise<void>((resolve) => {
			startWrite = resolve;
		});
		let finishWrite: () => void;
		const writePending = new Promise<void>((resolve) => {
			finishWrite = resolve;
		});
		const write = jest.fn(async (path: Path) => {
			if (path.value === "plugins/broken/manifest.json") throw new Error("PermissionDenied: os error 5");
			if (path.value !== "plugins/slow/slow.js") return;
			startWrite();
			await writePending;
		});
		const fp = {
			exists: async () => false,
			createRootPathIfNeed: async () => {},
			write,
		} as unknown as FileProvider;
		Reflect.get(client, "_assets").plugins = new PluginsAsset(fp);
		const saveConfig = jest.spyOn(config, "save");

		const refreshed = client.config(true);
		await writeStarted;
		await new Promise<void>((resolve) => setImmediate(resolve));
		const savedWhileWriting = saveConfig.mock.calls.length;
		const emittedWhileWriting = emit.mock.calls.length;
		finishWrite();

		await expect(refreshed).resolves.toMatchObject({ toolsRepository: TOOLS });

		expect(savedWhileWriting).toBe(0);
		expect(emittedWhileWriting).toBe(0);
		expect(saveConfig).toHaveBeenCalledTimes(1);
		expect(config.get("toolsRepository")).toBe(TOOLS);
		expect(emit).toHaveBeenCalledWith("config-updated", {});
	});

	test.each(["success", "failure"])(
		"preserves enterprise settings changed during plugin sync on %s",
		async (outcome) => {
			const { client, config } = setup();
			config.set("enterprise", { ...config.get("enterprise"), pluginSyncFailures: ["previous"] });
			Reflect.get(client, "_assets").plugins.sync.mockImplementation(async () => {
				const enterprise = config.get("enterprise");
				config.set("enterprise", { ...enterprise, modules: { ...enterprise.modules, quiz: false } });
				if (outcome === "failure") throw new Error("Failed to enumerate plugins");
			});

			await client.config(true);

			expect(config.get("enterprise").modules.quiz).toBe(false);
			expect(config.get("enterprise").pluginSyncFailures).toEqual(outcome === "failure" ? "all" : undefined);
		},
	);

	test("excludes failed GES plugin updates and removals from getPlugins until a successful retry", async () => {
		const { client, config, setServerPlugins, statuses } = setup();
		let canWrite = true;
		const files = new Map<string, string>();
		const children = (path: Path) => [...files.keys()].filter((file) => file.startsWith(`${path.value}/`));
		const fp = {
			exists: async (path: Path) => files.has(path.value) || children(path).length > 0,
			readdir: async (path: Path) => [
				...new Set(children(path).map((file) => file.slice(path.value.length + 1).split("/")[0])),
			],
			isFolder: async (path: Path) => children(path).length > 0,
			read: async (path: Path) => files.get(path.value),
			delete: async (path: Path) => {
				if (!canWrite) throw new Error("Cannot remove obsolete plugin");
				for (const file of children(path)) files.delete(file);
			},
			write: async (path: Path, content: string) => {
				if (!canWrite && path.value === "plugins/updated/updated.js") throw new Error("Cannot replace script");
				files.set(path.value, content);
			},
			createRootPathIfNeed: async () => {},
		} as unknown as FileProvider;
		const plugin = (id: string, version = "1.0.0"): PluginConfig => ({
			metadata: { id, name: id, version, entryPoint: `${id}.js`, disabled: false },
			script: `// ${id}, ${version}`,
		});
		const assets = new PluginsAsset(fp);
		await assets.addFromConfig(plugin("obsolete"));
		await assets.addFromConfig(plugin("updated"));
		setServerPlugins([plugin("updated", "2.0.0"), plugin("healthy")]);
		Reflect.get(client, "_assets").plugins = assets;
		canWrite = false;

		await client.config(true);
		expect(config.get("enterprise").pluginSyncFailures).toEqual(["obsolete", "updated"]);

		const command = Object.create(getPlugins) as typeof getPlugins;
		const local = YamlFileConfig.dummy<WorkspaceConfig>();
		Reflect.set(command, "_app", {
			wm: {
				getWorkspaceAssets: (path?: string) => new WorkspaceAssets(fp, path === "/local" ? local : config),
			},
		});
		const ids = async (workspacePath?: string) =>
			(await command.do({ workspacePath })).plugins.map(({ metadata }) => metadata.id).sort();
		expect(await ids("/ges")).toEqual(["healthy"]);
		expect(await ids()).toEqual(["healthy"]);
		expect(await ids("/local")).toEqual(["healthy", "obsolete", "updated"]);

		canWrite = true;
		await client.config(true);
		const retry = new URL(jest.mocked(fetch).mock.calls.at(-1)[0].toString()).searchParams;
		expect(retry.has("hash")).toBe(false);
		expect(retry.get("synonyms")).toBe("1");
		expect(config.get("enterprise").pluginSyncFailures).toBeUndefined();
		expect(await ids("/ges")).toEqual(["healthy", "updated"]);
		await client.config(true);
		expect(statuses).toEqual([200, 200, 304]);
	});

	test.each(["readdir", "isFolder"])(
		"%s failure keeps revoked plugins unavailable until the next refresh",
		async (failure) => {
			const { client, config, statuses } = setup();
			let installed = true;
			const readdir = jest.fn(async (path: Path) =>
				path.value === "plugins" ? ["revoked"] : ["manifest.json", "revoked.js"],
			);
			const isFolder = jest.fn(async () => true);
			const fp = {
				exists: async () => installed,
				readdir,
				isFolder,
				read: async (path: Path) =>
					path.nameWithExtension === "manifest.json"
						? JSON.stringify({ id: "revoked", name: "Revoked", entryPoint: "revoked.js" })
						: "// revoked",
				delete: async () => {
					installed = false;
				},
			} as unknown as FileProvider;
			const assets = new PluginsAsset(fp);
			Reflect.get(client, "_assets").plugins = assets;
			Reflect.set(client, "_updateInterval", 300_000);
			const command = Object.create(getPlugins) as typeof getPlugins;
			Reflect.set(command, "_app", {
				wm: {
					getWorkspaceAssets: () => new WorkspaceAssets(fp, config),
				},
			});
			// The initial hash can read the plugin. The directory fails only during the subsequent sync.
			if (failure === "readdir") {
				readdir
					.mockResolvedValueOnce(["revoked"])
					.mockResolvedValueOnce(["manifest.json", "revoked.js"])
					.mockRejectedValueOnce(new Error("EIO reading plugins"));
			} else {
				isFolder.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("EIO checking folder"));
			}
			await client.config(true);

			expect(installed).toBe(true);
			expect(config.get("enterprise").pluginSyncFailures).toEqual(failure === "readdir" ? "all" : ["revoked"]);
			expect((await command.do({ workspacePath: "/ges" })).plugins).toEqual([]);
			await client.config();
			expect(statuses).toEqual([200]);

			jest.spyOn(Date, "now").mockReturnValue(Date.now() + 300_001);
			readdir.mockRejectedValueOnce(new Error("EIO computing local hash"));
			await client.config();
			expect(statuses).toEqual([200, 200]);
			expect(new URL(jest.mocked(fetch).mock.calls.at(-1)[0].toString()).searchParams.has("hash")).toBe(false);
			expect(installed).toBe(false);
			expect(config.get("enterprise").pluginSyncFailures).toBeUndefined();
		},
	);

	test("copies the path, then the client hash of the same config matches the server and GES answers 304", async () => {
		const { client, config, emit, statuses } = setup();

		await client.config(true);

		expect(config.get("toolsRepository")).toBe(TOOLS);
		expect(emit).toHaveBeenCalledWith("config-updated", {});

		await client.config(true);

		expect(statuses).toEqual([200, 304]);
		expect(emit).toHaveBeenCalledTimes(1);
		expect(config.get("toolsRepository")).toBe(TOOLS);
	});

	test("a changed path reaches the saved config and emits config-updated; a removed one clears it", async () => {
		const { client, config, emit, statuses, setServerTools } = setup();
		await client.config(true);

		setServerTools("gramax-test/other-tools");
		await client.config(true);

		expect(config.get("toolsRepository")).toBe("gramax-test/other-tools");
		expect(emit).toHaveBeenCalledTimes(2);

		setServerTools(undefined);
		await client.config(true);

		expect(config.get("toolsRepository")).toBeUndefined();
		expect(emit).toHaveBeenCalledTimes(3);

		await client.config(true);
		expect(statuses).toEqual([200, 200, 200, 304]);
	});

	test("the error check levels reach the saved config, and the same levels keep the 304", async () => {
		const { client, config, emit, statuses, setServerErrorCheck, setServerSynonyms } = setup();
		setServerSynonyms([["вклад", "депозит"]]);
		await client.config(true);
		expect(config.get("errorCheck")).toEqual({});
		expect(client.searchSynonyms()).toEqual([["вклад", "депозит"]]);

		setServerErrorCheck({ title: "error" });
		await client.config(true);
		expect(config.get("errorCheck")).toEqual({ title: "error" });
		expect(emit).toHaveBeenCalledTimes(2);

		await client.config(true);
		expect(statuses).toEqual([200, 200, 304]);
	});

	test("the portal keeps the dictionary out of the saved config, and an unchanged one costs a 304; a changed one comes again", async () => {
		const { client, config, statuses, setServerSynonyms } = setup();
		setServerSynonyms([["эдо", "электронный документооборот"]]);

		await client.config(true);
		expect(client.searchSynonyms()).toEqual([["эдо", "электронный документооборот"]]);
		expect(JSON.stringify(config.inner())).not.toContain("эдо");

		await client.config(true);
		setServerSynonyms([["вклад", "депозит"]]);
		await client.config(true);

		expect(client.searchSynonyms()).toEqual([["вклад", "депозит"]]);
		expect(statuses).toEqual([200, 304, 200]);

		setServerSynonyms([]);
		await client.config(true);
		await client.config(true);

		expect(client.searchSynonyms()).toEqual([]);
		expect(statuses).toEqual([200, 304, 200, 200, 304]);
	});

	test("outside the portal the dictionary is neither asked for nor kept, and the hash still matches", async () => {
		mockServerMode = false;
		const { client, statuses, setServerSynonyms } = setup();
		setServerSynonyms([["эдо", "электронный документооборот"]]);

		await client.config(true);
		await client.config(true);

		expect(client.searchSynonyms()).toEqual([]);
		expect(statuses).toEqual([200, 304]);
	});
});
