/**
 * @jest-environment node
 */
import { XxHash } from "@core/Hash/Hasher";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { XxHash as ServerXxHash } from "../../../services/core/Logic/utils/Hasher";
import GetClientWorkspace from "../../../services/target/enterprise/src/enterprise/services/config/GetWorkspaceConfig";
import { EnterpriseWorkspace } from "./EnterpriseWorkspace";

const TOOLS = "gramax-test/workspace-tools";

const serverWorkspace = (toolsRepository?: string) => ({
	name: "Workspace",
	webEditorUrl: "https://editor.example",
	services: { auth: { url: "https://ges.example/auth" }, gitProxy: { url: null } },
	layout: { items: [{ type: "catalog", name: "guide" }] },
	style: { css: "body {}", logo: "<svg>light</svg>", logoDark: null },
	plugins: [],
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
	const service = new GetClientWorkspace({ getWorkspace: async () => workspace } as never, {
		repository: async () => workspace.toolsRepository,
	});
	const statuses: number[] = [];

	jest.spyOn(global, "fetch").mockImplementation(async (input) => {
		const hash = new URL(input.toString()).searchParams.get("hash");
		let status = 200;
		let body: unknown;
		await service.execute(
			{ query: hash ? { hash } : {} } as never,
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

	return {
		client,
		config,
		emit,
		statuses,
		setServerTools: (toolsRepository?: string) => {
			workspace = serverWorkspace(toolsRepository);
		},
		setServerTemplates: (wordTemplates: { title: string; bufferBase64: string }[]) => {
			workspace = { ...serverWorkspace(TOOLS), wordTemplates };
		},
	};
};

describe("EnterpriseWorkspace: tools repository from GES", () => {
	beforeAll(async () => {
		await XxHash.init();
		await ServerXxHash.init();
	});

	afterEach(() => jest.restoreAllMocks());

	test("applies the config and says it changed though a template cannot be written", async () => {
		const { client, config, emit, setServerTemplates } = setup();
		setServerTemplates([{ title: "letter.docx", bufferBase64: Buffer.from("letter").toString("base64") }]);
		Reflect.get(client, "_assets").wordTemplates.add.mockRejectedValue(new Error("No space left on device"));

		await expect(client.config(true)).resolves.toMatchObject({ toolsRepository: TOOLS });

		expect(config.get("toolsRepository")).toBe(TOOLS);
		expect(emit).toHaveBeenCalledWith("config-updated", {});
	});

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
});
