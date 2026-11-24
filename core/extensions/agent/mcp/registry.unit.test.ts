import type { AgentMode } from "../core/agentMode";

let mockMode: AgentMode = "full";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "docportal"),
}));

jest.mock("../core/agentMode", () => ({ getAgentMode: () => mockMode }));

import type Application from "@app/types/Application";
import type { AgentLlmEndpoint } from "../llm/agentLlmEndpoint";
import { MCP_PROMPT_MAP } from "../prompts/mcpPromptMap";
import { AgentToolRegistry } from "./registry";
import { ok } from "./tool";

const ENTERPRISE_ENDPOINT: AgentLlmEndpoint = {
	kind: "enterprise",
	url: "https://enterprise.example.com",
	audioUrl: "https://example.test/ai-agent/audio",
	token: "t",
	model: "0",
	modelType: "openai",
	modelName: "gpt",
	protocol: "openai-completions",
};

const DIRECT_ENDPOINT: AgentLlmEndpoint = {
	kind: "direct",
	url: "https://api.example.com",
	apiKey: "k",
	protocol: "openai-completions",
};

const app = { agentManager: {} } as unknown as Application;

const availability = (endpoint: AgentLlmEndpoint) => ({ endpoint, browserAllowed: false });

const getRecognizeImageDescription = (endpoint: AgentLlmEndpoint) =>
	new AgentToolRegistry().getTools(availability(endpoint)).find((tool) => tool.name === "recognize_image")
		?.description;

describe("AgentToolRegistry.getTools", () => {
	it("describes recognize_image when the endpoint has an image recognition model", () => {
		const description = getRecognizeImageDescription({
			...ENTERPRISE_ENDPOINT,
			imageRecognitionModel: {
				model: "3",
				modelType: "anthropic",
				modelName: "vision",
				protocol: "anthropic-messages",
			},
		});

		expect(description).toBe(MCP_PROMPT_MAP.recognizeImage.description);
	});

	it.each([
		["the server has no image recognition model", ENTERPRISE_ENDPOINT],
		["the endpoint is direct", DIRECT_ENDPOINT],
	])("does not offer recognize_image when %s", (_name, endpoint) => {
		expect(getRecognizeImageDescription(endpoint)).toBeUndefined();
	});

	it("lets recognize_image take pdf pages instead of a separate pdf rendering tool", () => {
		const tools = new AgentToolRegistry().getTools(
			availability({
				...ENTERPRISE_ENDPOINT,
				imageRecognitionModel: {
					model: "3",
					modelType: "anthropic",
					modelName: "vision",
					protocol: "anthropic-messages",
				},
			}),
		);

		expect(tools.find((tool) => tool.name === "recognize_image")?.inputSchema.properties).toHaveProperty("pages");
		expect(tools.map((tool) => tool.name)).not.toContain("render_pdf_pages");
	});

	it("keeps the descriptions of the other tools", () => {
		const registry = new AgentToolRegistry();
		const descriptions = (endpoint: AgentLlmEndpoint) =>
			registry
				.getTools(availability(endpoint))
				.filter((tool) => tool.name !== "recognize_image")
				.map((tool) => tool.description);

		expect(descriptions(DIRECT_ENDPOINT)).toEqual(descriptions(ENTERPRISE_ENDPOINT));
	});
});

describe("AgentToolRegistry.executeTool", () => {
	it("passes the abort signal to the tool", async () => {
		const execute = jest.fn(async () => ok(null));
		const probe = { name: "probe", description: "", inputSchema: { type: "object" as const }, execute };
		const { signal } = new AbortController();

		await new AgentToolRegistry().executeTool(
			[probe],
			"probe",
			{},
			app,
			undefined as never,
			undefined as never,
			undefined,
			undefined,
			undefined,
			signal,
		);

		expect(execute).toHaveBeenCalledWith(expect.objectContaining({ signal }));
	});
});

const ctx = {} as never;

const toolNames = () =>
	new AgentToolRegistry()
		.getTools(availability(ENTERPRISE_ENDPOINT))
		.map((tool) => tool.name)
		.sort();

describe("AgentToolRegistry modes", () => {
	it("offers only read-only tools in read-only mode", () => {
		mockMode = "readOnly";
		expect(toolNames()).toEqual(
			[
				"compact_context",
				"get_catalog_item_headings",
				"get_navigation",
				"list_catalogs",
				"read_catalog_item",
				"search_catalogs",
			].sort(),
		);
	});

	it("refuses to execute a writing tool in read-only mode", async () => {
		mockMode = "readOnly";
		const registry = new AgentToolRegistry();
		const tools = registry.getTools(availability(ENTERPRISE_ENDPOINT));
		const result = await registry.executeTool(tools, "write_catalog_item", {}, app, ctx, {} as never);
		expect(JSON.stringify(result)).toContain("Unknown tool name");
	});

	it("offers writing tools in full mode", () => {
		mockMode = "full";
		const names = toolNames();
		expect(names).toContain("write_catalog_item");
		expect(names).toContain("delete_catalog_item");
		expect(names).toContain("git_discard");
	});
});
