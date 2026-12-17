import type { AgentEvent } from "../../core/events";
import { CatalogItemLookup } from "../../mcp/utils/catalogPaths";
import { formatMessageDate, getSystemPrompt } from "../../prompts";
import { AgentLlmAdapter } from "../agentLlmAdapter";
import { OpenAiResponsesLlmEventMapper } from "./agentLlmOpenAiResponsesEventMapper";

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
const mapper = new OpenAiResponsesLlmEventMapper();

const createAdapter = (reasoningEffort?: string) =>
	new AgentLlmAdapter({
		kind: "enterpriseCloud",
		url: "https://example.test",
		audioUrl: "https://example.test/ai-agent/audio",
		model: "0",
		modelType: "openai",
		modelName: "gpt-5.6-sol",
		protocol: "openai-responses",
		reasoningEffort,
	});

const SEARCH_TOOL = {
	name: "search_catalogs",
	description: "Search in catalogs",
	inputSchema: {
		type: "object" as const,
		properties: { query: { type: "string" } },
		required: ["query"],
		additionalProperties: false,
	},
	execute: jest.fn(),
};

const USER_EVENTS: AgentEvent[] = [{ type: "user_message", turnId: "turn-1", ts: 1, content: "Hi" }];

const buildRequestBody = (events: AgentEvent[], adapter = createAdapter(), tools?: (typeof SEARCH_TOOL)[]) =>
	mapper.buildRequestBody(defaultApp, defaultCtx, defaultCommands, events, tools, undefined, adapter);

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

describe("OpenAiResponsesLlmEventMapper.eventsToConversation", () => {
	test("a user message pushed into a turn follows its tool results", async () => {
		const conversation = await mapper.eventsToConversation(defaultApp, defaultCtx, defaultCommands, STEERED_TURN);

		expect(conversation.input).toEqual([
			{ role: "user", content: withDate(1, "find docs") },
			{ role: "assistant", content: "Searching" },
			{ type: "function_call", call_id: "call-1", name: "search_catalogs", arguments: '{"query":"docs"}' },
			{ type: "function_call_output", call_id: "call-1", output: '{"hits":[]}' },
			{ role: "user", content: "only in Gramax" },
			{ role: "assistant", content: "Found" },
		]);
	});

	test("puts the system prompt into instructions and tool calls into input items", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "find docs" },
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 2,
				content: "Searching",
				contentPreview: "Searching",
				reasoningContent: "The user wants docs",
			},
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
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 5,
				content: "Nothing found",
				contentPreview: "Nothing found",
			},
			{ type: "turn_finished", turnId: "turn-1", ts: 6, status: "completed" },
		];

		const conversation = await mapper.eventsToConversation(defaultApp, defaultCtx, defaultCommands, events);

		expect(conversation).toEqual({
			instructions: await getSystemPrompt(defaultApp, defaultCtx),
			input: [
				{ role: "user", content: withDate(1, "find docs") },
				{ role: "assistant", content: "Searching" },
				{ type: "function_call", call_id: "call-1", name: "search_catalogs", arguments: '{"query":"docs"}' },
				{ type: "function_call_output", call_id: "call-1", output: '{"hits":[]}' },
				{ role: "assistant", content: "Nothing found" },
			],
		});
	});

	test("resets the input on context compaction", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "old question" },
			{ type: "turn_finished", turnId: "turn-1", ts: 2, status: "completed" },
			{ type: "context_compacted", turnId: "turn-2", ts: 3, summary: "Summary", tailUserMessages: [] },
		];

		const { input } = await mapper.eventsToConversation(defaultApp, defaultCtx, defaultCommands, events);

		expect(input).toEqual([{ role: "user", content: "Summary" }]);
	});
});

describe("OpenAiResponsesLlmEventMapper.buildRequestBody", () => {
	test("builds a stateless streaming request", async () => {
		const result = await buildRequestBody(USER_EVENTS);

		expect(result.body).toEqual({
			model: "0",
			instructions: await getSystemPrompt(defaultApp, defaultCtx),
			input: [{ role: "user", content: withDate(1, "Hi") }],
			stream: true,
			store: false,
		});
	});

	test("maps tools to non-strict function tools", async () => {
		const result = await buildRequestBody(USER_EVENTS, createAdapter(), [SEARCH_TOOL]);

		expect(result.body.tool_choice).toBe("auto");
		expect(result.body.tools).toEqual([
			{
				type: "function",
				name: "search_catalogs",
				description: "Search in catalogs",
				parameters: {
					type: "object",
					properties: { query: { type: "string" } },
					required: ["query"],
					additionalProperties: false,
				},
				strict: false,
			},
		]);
	});

	test("adds the selected reasoning effort as reasoning.effort", async () => {
		const result = await buildRequestBody(USER_EVENTS, createAdapter("high"));

		expect(result.body.reasoning).toEqual({ effort: "high" });
	});
});

describe("OpenAiResponsesLlmEventMapper.buildSimpleRequestBody", () => {
	test("sends the system prompt as instructions without reasoning effort", () => {
		const result = mapper.buildSimpleRequestBody(createAdapter("high"), "system", "user");

		expect(result.body).toEqual({
			model: "0",
			instructions: "system",
			input: [{ role: "user", content: "user" }],
			stream: true,
			store: false,
		});
	});
});

describe("OpenAiResponsesLlmEventMapper.buildImageRequestBody", () => {
	test("sends images as input_image data urls", () => {
		const result = mapper.buildImageRequestBody(createAdapter(), "what is it", [
			{ mime: "image/png", base64: "AAA" },
		]);

		expect(result.body).toEqual({
			model: "0",
			input: [
				{
					role: "user",
					content: [
						{ type: "input_text", text: "what is it" },
						{ type: "input_image", image_url: "data:image/png;base64,AAA" },
					],
				},
			],
			stream: true,
			store: false,
		});
	});
});
