import { AgentLlmClient } from "../llm/agentLlmClient";
import type { AgentLlmRequestBody } from "../llm/agentLlmContracts";
import { ok, type ToolDefinition } from "../mcp/tool";
import { CatalogItemLookup } from "../mcp/utils/catalogPaths";
import { AGENT_PROMPT_MAP } from "../prompts/agentPromptMap";
import { COMPACTION_PROMPT_MAP } from "../prompts/compactionPromptMap";
import { agentConfig } from "./agentConfig";
import { ContextCompactor } from "./compaction";
import type { AgentEvent } from "./events";

jest.mock("./agentMode", () => ({ getAgentMode: () => "full" }));
jest.spyOn(CatalogItemLookup, "canRead").mockReturnValue(true);

const app = {
	agentManager: { secrets: { refs: () => ({}) } },
	wm: { current: () => ({ getCatalog: async () => null }) },
} as never;
const ctx = {} as never;
const commands = {} as never;

const tools: ToolDefinition[] = [
	{
		name: "search_catalogs",
		description: "search",
		inputSchema: { type: "object", properties: { query: { type: "string" } } },
		execute: async () => ok({}),
	},
];

const events: AgentEvent[] = [
	{ type: "user_message", turnId: "turn-1", ts: 1, content: "find docs" },
	{
		type: "tool_call_requested",
		turnId: "turn-1",
		ts: 2,
		toolCallId: "call-1",
		name: "search_catalogs",
		arguments: { query: "docs" },
	},
	{
		type: "tool_result",
		turnId: "turn-1",
		ts: 3,
		toolCallId: "call-1",
		name: "search_catalogs",
		content: '{"hits":[]}',
		contentPreview: '{"hits":[]}',
		fullLength: 11,
		isError: false,
	},
];

function createClient(response: { content?: string; tool_calls?: unknown[] }) {
	const client = AgentLlmClient.create({
		kind: "direct",
		url: "https://direct.example.com",
		apiKey: "key",
		protocol: "openai-completions",
	});
	const sent: AgentLlmRequestBody[] = [];
	jest.spyOn(client.chat, "streamIteration").mockImplementation(async (_adapter, requestBody) => {
		sent.push(requestBody);
		return response as never;
	});
	return { client, sent };
}

describe("ContextCompactor.compact", () => {
	test("sends the step request with the summary request appended", async () => {
		const { client, sent } = createClient({ content: "summary" });
		const stepBody = (
			await client.mapper.buildRequestBody(app, ctx, commands, events, tools, undefined, client.adapter)
		).body as Record<string, unknown>;

		await new ContextCompactor(client, 1000).compact(app, ctx, commands, events, tools, undefined);

		const { messages, ...compactionRest } = sent[0].body as Record<string, unknown>;
		const { messages: stepMessages, ...stepRest } = stepBody;
		expect(compactionRest).toEqual(stepRest);
		expect(messages).toEqual([
			...(stepMessages as unknown[]),
			{ role: "user", content: COMPACTION_PROMPT_MAP.summaryRequest },
		]);
	});

	test("fails when the model calls a tool instead of writing the summary", async () => {
		const { client } = createClient({
			content: "",
			tool_calls: [{ id: "call-2", type: "function", function: { name: "search_catalogs", arguments: "{}" } }],
		});

		await expect(
			new ContextCompactor(client, 1000).compact(app, ctx, commands, events, tools, undefined),
		).rejects.toThrow();
	});
});

describe("ContextCompactor.toModelContent", () => {
	const finishedTurnIds = new Set(["turn-1"]);
	const oversized = "x".repeat(agentConfig.toolPayloadMaxTokens * agentConfig.charsPerTokenEstimate);
	const toolResult = (content: string, name = "transcribe_audio"): Extract<AgentEvent, { type: "tool_result" }> => ({
		type: "tool_result",
		turnId: "turn-1",
		ts: 1,
		toolCallId: "call-1",
		name,
		content,
		contentPreview: content,
		fullLength: content.length,
		isError: false,
	});

	test("keeps the attachment path of a cleared result", () => {
		const content = JSON.stringify({ attachmentItemPath: "@attachments/a-transcript.md", text: oversized });

		expect(JSON.parse(ContextCompactor.toModelContent(toolResult(content), finishedTurnIds))).toEqual({
			attachmentItemPath: "@attachments/a-transcript.md",
			cleared: AGENT_PROMPT_MAP.toolResultClearedToAttachment,
		});
	});

	test("keeps the rendered pdf pages of a cleared image recognition result", () => {
		const renderedPages = [{ page: 3, attachmentItemPath: "@attachments/a7" }];
		const content = JSON.stringify({ attachmentItemPath: "@attachments/a6", text: oversized, renderedPages });

		expect(
			JSON.parse(ContextCompactor.toModelContent(toolResult(content, "recognize_image"), finishedTurnIds)),
		).toEqual({
			attachmentItemPath: "@attachments/a6",
			renderedPages,
			cleared: AGENT_PROMPT_MAP.toolResultClearedToAttachment,
		});
	});

	test("clears a result without an attachment path entirely", () => {
		const content = JSON.stringify({ text: oversized });

		expect(ContextCompactor.toModelContent(toolResult(content), finishedTurnIds)).toBe(
			AGENT_PROMPT_MAP.toolResultCleared,
		);
	});

	test("clears a large read_document result entirely despite its attachment path", () => {
		const content = JSON.stringify({ attachmentItemPath: "catalog/article", content: oversized });

		expect(ContextCompactor.toModelContent(toolResult(content, "read_document"), finishedTurnIds)).toBe(
			AGENT_PROMPT_MAP.toolResultCleared,
		);
	});
});
