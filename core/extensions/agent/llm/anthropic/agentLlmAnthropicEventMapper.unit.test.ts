import type { AgentEvent } from "../../core/events";
import { CatalogItemLookup } from "../../mcp/utils/catalogPaths";
import { formatMessageDate, getSystemPrompt } from "../../prompts";
import { AgentLlmAdapter } from "../agentLlmAdapter";
import { agentLlmConfig } from "../agentLlmConfig";
import type { AgentLlmModelSelection } from "../agentLlmEndpoint";
import { AnthropicLlmEventMapper } from "./agentLlmAnthropicEventMapper";

jest.mock("../../core/agentMode", () => ({ getAgentMode: () => "full" }));
jest.spyOn(CatalogItemLookup, "canRead").mockReturnValue(true);
jest.spyOn(CatalogItemLookup, "getReadableCatalog").mockImplementation(
	async (app, ctx, name) => (await app.wm.current().getCatalog(name, ctx)) ?? null,
);

const defaultApp = {
	agentManager: {
		secrets: {
			refs: () => ({}),
		},
	},
	wm: {
		current: () => ({
			getCatalog: async () => null,
		}),
	},
} as never;

const defaultCtx = {} as never;
const withDate = (ts: number, text: string) => `${formatMessageDate(ts)}\n\n${text}`;
const defaultCommands = {} as never;
const mapper = new AnthropicLlmEventMapper();

async function mapEvents(events: AgentEvent[], catalogName?: string, trailingUserText?: string) {
	return mapper.eventsToMessages(defaultApp, defaultCtx, defaultCommands, events, catalogName, trailingUserText);
}

const STEERED_TURN: AgentEvent[] = [
	{ type: "user_message", turnId: "turn-1", ts: 1, content: "find docs" },
	{ type: "assistant_message", turnId: "turn-1", ts: 2, content: "Searching", contentPreview: "Searching" },
	{
		type: "tool_call_requested",
		turnId: "turn-1",
		ts: 3,
		toolCallId: "call-1",
		name: "search_catalogs",
		arguments: { query: "docs" },
	},
	{
		type: "tool_result",
		turnId: "turn-1",
		ts: 4,
		toolCallId: "call-1",
		name: "search_catalogs",
		content: '{"hits":[]}',
		contentPreview: '{"hits":[]}',
		fullLength: 11,
		isError: false,
	},
	{ type: "user_message", turnId: "turn-1", ts: 5, content: "only in Gramax" },
	{ type: "assistant_message", turnId: "turn-1", ts: 6, content: "Found", contentPreview: "Found" },
	{ type: "turn_finished", turnId: "turn-1", ts: 7, status: "completed" },
];

describe("AnthropicLlmEventMapper.eventsToMessages", () => {
	test("a user message pushed into a turn joins its tool results in one user message", async () => {
		const result = await mapEvents(STEERED_TURN);

		expect(result.messages).toEqual([
			{ role: "user", content: withDate(1, "find docs") },
			{
				role: "assistant",
				content: [
					{ type: "text", text: "Searching" },
					{ type: "tool_use", id: "call-1", name: "search_catalogs", input: { query: "docs" } },
				],
			},
			{
				role: "user",
				content: [
					{ type: "tool_result", tool_use_id: "call-1", content: '{"hits":[]}' },
					{ type: "text", text: "only in Gramax" },
				],
			},
			{ role: "assistant", content: "Found" },
		]);
	});

	test("extracts the system prompt separately from the message list", async () => {
		const events: AgentEvent[] = [{ type: "user_message", turnId: "turn-1", ts: 1, content: "Hi" }];

		const result = await mapEvents(events);

		expect(result.system).toBe(await getSystemPrompt(defaultApp, defaultCtx));
		expect(result.messages).toEqual([{ role: "user", content: withDate(1, "Hi") }]);
	});

	test("passes plain user/assistant text through unchanged", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "Hi" },
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 2,
				content: "Hello there",
				contentPreview: "Hello there",
			},
			{ type: "turn_finished", turnId: "turn-1", ts: 3, status: "completed" },
		];

		const result = await mapEvents(events);

		expect(result.messages).toEqual([
			{ role: "user", content: withDate(1, "Hi") },
			{ role: "assistant", content: "Hello there" },
		]);
	});

	test("converts a tool call and result into tool_use/tool_result blocks", async () => {
		const events: AgentEvent[] = [
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 1,
				content: "Checking...",
				contentPreview: "Checking...",
			},
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 2,
				toolCallId: "call-1",
				name: "search",
				arguments: { query: "gramax" },
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 3,
				toolCallId: "call-1",
				name: "search",
				content: "42",
				contentPreview: "42",
				fullLength: 2,
				isError: false,
			},
			{ type: "turn_finished", turnId: "turn-1", ts: 4, status: "completed" },
		];

		const result = await mapEvents(events);

		expect(result.messages).toEqual([
			{
				role: "assistant",
				content: [
					{ type: "text", text: "Checking..." },
					{ type: "tool_use", id: "call-1", name: "search", input: { query: "gramax" } },
				],
			},
			{ role: "user", content: [{ type: "tool_result", tool_use_id: "call-1", content: "42" }] },
		]);
	});

	test("merges consecutive tool results from the same step into one user message", async () => {
		const events: AgentEvent[] = [
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 1,
				content: "",
				contentPreview: "",
			},
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 2,
				toolCallId: "call-1",
				name: "search_catalogs",
				arguments: {},
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 3,
				toolCallId: "call-1",
				name: "search_catalogs",
				contentPreview: "ok-1",
				fullLength: 4,
				isError: false,
			},
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 4,
				toolCallId: "call-2",
				name: "read_catalog_item",
				arguments: {},
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 5,
				toolCallId: "call-2",
				name: "read_catalog_item",
				contentPreview: "ok-2",
				fullLength: 4,
				isError: false,
			},
		];

		const result = await mapEvents(events);

		expect(result.messages).toEqual([
			{
				role: "assistant",
				content: [
					{ type: "tool_use", id: "call-1", name: "search_catalogs", input: {} },
					{ type: "tool_use", id: "call-2", name: "read_catalog_item", input: {} },
				],
			},
			{
				role: "user",
				content: [
					{ type: "tool_result", tool_use_id: "call-1", content: "ok-1" },
					{ type: "tool_result", tool_use_id: "call-2", content: "ok-2" },
				],
			},
		]);
	});

	test("merges consecutive plain user turns into one message with two text blocks", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "First" },
			{ type: "user_message", turnId: "turn-2", ts: 2, content: "Second" },
		];

		const result = await mapEvents(events);

		expect(result.messages).toEqual([
			{
				role: "user",
				content: [
					{ type: "text", text: withDate(1, "First") },
					{ type: "text", text: "Second" },
				],
			},
		]);
	});

	test("appends the trailing user text and merges it with the preceding user turn", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "Hi" },
			{ type: "turn_finished", turnId: "turn-1", ts: 2, status: "completed" },
		];

		const result = await mapEvents(events, undefined, "Summarize now");

		expect(result.messages).toEqual([
			{
				role: "user",
				content: [
					{ type: "text", text: withDate(1, "Hi") },
					{ type: "text", text: "Summarize now" },
				],
			},
		]);
	});

	test("skips an assistant turn with neither content nor tool calls", async () => {
		const events: AgentEvent[] = [
			{ type: "assistant_message", turnId: "turn-1", ts: 1, content: "", contentPreview: "" },
			{ type: "turn_finished", turnId: "turn-1", ts: 2, status: "completed" },
			{ type: "user_message", turnId: "turn-2", ts: 3, content: "Hi" },
		];

		const result = await mapEvents(events);

		expect(result.messages).toEqual([{ role: "user", content: withDate(3, "Hi") }]);
	});

	test("context_compacted resets prior history to the tail messages and summary", async () => {
		const tailUser: Extract<AgentEvent, { type: "user_message" }> = {
			type: "user_message",
			turnId: "turn-1",
			ts: 1,
			content: "keep me",
		};
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "old request" },
			{
				type: "context_compacted",
				turnId: "turn-1",
				ts: 2,
				summary: "handoff summary",
				tailUserMessages: [tailUser],
			},
		];

		const result = await mapEvents(events);

		expect(result.messages).toEqual([
			{
				role: "user",
				content: [
					{ type: "text", text: withDate(tailUser.ts, "keep me") },
					{ type: "text", text: "handoff summary" },
				],
			},
		]);
	});
});

describe("AnthropicLlmEventMapper.toolsToLlmFormat", () => {
	test("maps ToolDefinition list to Anthropic's tool shape", () => {
		expect(
			mapper.toolsToLlmFormat([
				{
					name: "search_catalogs",
					description: "Search in catalogs",
					inputSchema: {
						type: "object",
						properties: { query: { type: "string" } },
						required: ["query"],
						additionalProperties: false,
					},
					execute: jest.fn(),
				},
			]),
		).toEqual([
			{
				name: "search_catalogs",
				description: "Search in catalogs",
				input_schema: {
					type: "object",
					properties: { query: { type: "string" } },
					required: ["query"],
					additionalProperties: false,
				},
			},
		]);
	});
});

const ANTHROPIC_MODEL_SELECTION: AgentLlmModelSelection = {
	model: "1",
	modelType: "anthropic",
	modelName: "claude-sonnet-5",
	protocol: "anthropic-messages",
};

describe("AnthropicLlmEventMapper.buildRequestBody", () => {
	test("assembles model, max_tokens, system and tools", async () => {
		const events: AgentEvent[] = [{ type: "user_message", turnId: "turn-1", ts: 1, content: "Hi" }];
		const adapter = new AgentLlmAdapter({
			kind: "direct",
			url: "https://example.test",
			apiKey: "key",
			protocol: "openai-completions",
		});

		const result = await mapper.buildRequestBody(
			defaultApp,
			defaultCtx,
			defaultCommands,
			events,
			[
				{
					name: "search",
					description: "Search",
					inputSchema: { type: "object", additionalProperties: false },
					execute: jest.fn(),
				},
			],
			undefined,
			adapter,
		);

		expect(result.body).toEqual({
			model: agentLlmConfig.model,
			messages: [{ role: "user", content: withDate(1, "Hi") }],
			max_tokens: agentLlmConfig.anthropicMaxOutputTokens,
			stream: true,
			cache_control: { type: "ephemeral" },
			system: [
				{
					type: "text",
					text: await getSystemPrompt(defaultApp, defaultCtx),
					cache_control: { type: "ephemeral" },
				},
			],
			tools: [
				{
					name: "search",
					description: "Search",
					input_schema: { type: "object", properties: {}, additionalProperties: false },
				},
			],
			tool_choice: { type: "auto" },
		});
	});

	test("adds the selected reasoning effort as output_config.effort", async () => {
		const events: AgentEvent[] = [{ type: "user_message", turnId: "turn-1", ts: 1, content: "Hi" }];
		const adapter = new AgentLlmAdapter({
			kind: "enterpriseCloud",
			url: "https://example.test",
			audioUrl: "https://example.test/ai-agent/audio",
			...ANTHROPIC_MODEL_SELECTION,
			reasoningEffort: "high",
		});

		const result = await mapper.buildRequestBody(
			defaultApp,
			defaultCtx,
			defaultCommands,
			events,
			undefined,
			undefined,
			adapter,
		);

		expect(result.body.output_config).toEqual({ effort: "high" });
	});

	test("omits output_config when no reasoning effort is selected", async () => {
		const events: AgentEvent[] = [{ type: "user_message", turnId: "turn-1", ts: 1, content: "Hi" }];
		const adapter = new AgentLlmAdapter({
			kind: "enterpriseCloud",
			url: "https://example.test",
			audioUrl: "https://example.test/ai-agent/audio",
			...ANTHROPIC_MODEL_SELECTION,
		});

		const result = await mapper.buildRequestBody(
			defaultApp,
			defaultCtx,
			defaultCommands,
			events,
			undefined,
			undefined,
			adapter,
		);

		expect(result.body).not.toHaveProperty("output_config");
	});
});

describe("AnthropicLlmEventMapper.buildImageRequestBody", () => {
	test("sends images as base64 sources before the prompt", () => {
		const adapter = new AgentLlmAdapter({
			kind: "enterpriseCloud",
			url: "https://example.test",
			audioUrl: "https://example.test/ai-agent/audio",
			...ANTHROPIC_MODEL_SELECTION,
		});

		const result = mapper.buildImageRequestBody(adapter, "what is it", [{ mime: "image/png", base64: "AAA" }]);

		expect(result.body.messages).toEqual([
			{
				role: "user",
				content: [
					{ type: "image", source: { type: "base64", media_type: "image/png", data: "AAA" } },
					{ type: "text", text: "what is it" },
				],
			},
		]);
	});
});

describe("AnthropicLlmEventMapper.buildSimpleRequestBody", () => {
	test("does not send the selected reasoning effort", () => {
		const adapter = new AgentLlmAdapter({
			kind: "enterpriseCloud",
			url: "https://example.test",
			audioUrl: "https://example.test/ai-agent/audio",
			...ANTHROPIC_MODEL_SELECTION,
			reasoningEffort: "high",
		});

		const result = mapper.buildSimpleRequestBody(adapter, "system", "user");

		expect(result.body).not.toHaveProperty("output_config");
	});
});
