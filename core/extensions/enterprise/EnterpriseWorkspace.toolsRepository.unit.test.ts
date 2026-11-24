/**
 * @jest-environment node
 */
import { XxHash } from "@core/Hash/Hasher";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { XxHash as ServerXxHash } from "../../../services/core/Logic/utils/Hasher";
import GetClientWorkspace from "../../../services/target/enterprise/src/enterprise/services/config/GetWorkspaceConfig";
import { EnterpriseWorkspace } from "./EnterpriseWorkspace";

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
	let synonyms: string[][] = [];
	let errorCheck: Record<string, string> = {};
	const service = new GetClientWorkspace(
		{
			getWorkspace: async () => workspace,
			getErrorCheck: async () => errorCheck,
			getSynonyms: async () => ({ groups: synonyms }),
			getWorkspaceWidgets: async () => [],
		} as never,
		{
			repository: async () => workspace.toolsRepository,
		},
	);
	const statuses: number[] = [];

	jest.spyOn(global, "fetch").mockImplementation(async (input) => {
		const hash = new URL(input.toString()).searchParams.get("hash");
		let status = 200;
		let body: unknown;
		await service.execute(
			{ query: hash ? { hash, synonyms: new URL(input.toString()).searchParams.get("synonyms") } : {} } as never,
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
