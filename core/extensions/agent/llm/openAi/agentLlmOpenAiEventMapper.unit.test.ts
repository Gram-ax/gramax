import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { AgentErrorType } from "../../core/agentError";
import type { AgentEvent } from "../../core/events";
import { CatalogItemLookup } from "../../mcp/utils/catalogPaths";
import { formatMessageDate, getSystemPrompt, getUserMessage } from "../../prompts";
import { AGENT_PROMPT_MAP } from "../../prompts/agentPromptMap";
import { SKILL_PROMPT_MAP } from "../../prompts/skills/skillPromptMap";
import { AgentLlmAdapter } from "../agentLlmAdapter";
import { OpenAiAgentLlmEventMapper } from "./agentLlmOpenAiEventMapper";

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
const mapper = new OpenAiAgentLlmEventMapper();

async function mapEvents(events: AgentEvent[], catalogName?: string) {
	return mapper.eventsToMessages(defaultApp, defaultCtx, defaultCommands, events, catalogName);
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

describe("mapAgentEventsToChatCompletionMessages", () => {
	test("a user message pushed into a turn follows its tool results", async () => {
		expect(await mapEvents(STEERED_TURN)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
			{ role: "user", content: withDate(1, "find docs") },
			{
				role: "assistant",
				content: "Searching",
				tool_calls: [
					{
						id: "call-1",
						type: "function",
						function: { name: "search_catalogs", arguments: '{"query":"docs"}' },
					},
				],
			},
			{ role: "tool", tool_call_id: "call-1", content: '{"hits":[]}' },
			{ role: "user", content: "only in Gramax" },
			{ role: "assistant", content: "Found" },
		]);
	});

	test("prepends system message and keeps completed tool call pairs", async () => {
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
			{ type: "turn_finished", turnId: "turn-1", ts: 4, status: "completed" },
		];

		expect(await mapEvents(events)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
			{ role: "user", content: withDate(1, "find docs") },
			{
				role: "assistant",
				content: null,
				tool_calls: [
					{
						id: "call-1",
						type: "function",
						function: {
							name: "search_catalogs",
							arguments: '{"query":"docs"}',
						},
					},
				],
			},
			{ role: "tool", tool_call_id: "call-1", content: '{"hits":[]}' },
		]);
	});

	test("adds browser preamble to system prompt only for browser-allowed turn", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "find docs", browserAllowed: true },
		];

		expect(await mapEvents(events)).toEqual([
			{
				role: "system",
				content: await getSystemPrompt(defaultApp, defaultCtx, undefined, undefined, true),
			},
			{ role: "user", content: withDate(1, "find docs") },
		]);
	});

	test("keeps user message from failed turns but skips incomplete tool calls", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "create a section" },
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 2,
				toolCallId: "call-1",
				name: "create_catalog_item",
				arguments: { type: "category", title: "drafts" },
			},
			{ type: "error", turnId: "turn-1", ts: 3, message: "aborted", errorType: AgentErrorType.Unexpected },
			{
				type: "turn_finished",
				turnId: "turn-1",
				ts: 4,
				status: "failed",
			},
			{ type: "user_message", turnId: "turn-2", ts: 5, content: "continue" },
			{ type: "assistant_message", turnId: "turn-2", ts: 6, content: "ok", contentPreview: "ok" },
			{ type: "turn_finished", turnId: "turn-2", ts: 7, status: "completed" },
		];

		expect(await mapEvents(events)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
			{ role: "user", content: withDate(1, "create a section") },
			{ role: "user", content: "continue" },
			{ role: "assistant", content: "ok" },
		]);
	});

	test("drops partial assistant text from interrupted turns", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "Создай раздел Drafts" },
			{ type: "assistant_delta", turnId: "turn-1", ts: 2, content: "План:\n1) " },
			{ type: "assistant_delta", turnId: "turn-1", ts: 3, content: "найду каталог" },
			{ type: "turn_finished", turnId: "turn-1", ts: 4, status: "cancelled" },
			{ type: "user_message", turnId: "turn-2", ts: 5, content: "Нет, раздел Archive" },
			{ type: "turn_finished", turnId: "turn-2", ts: 6, status: "completed" },
		];

		expect(await mapEvents(events)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
			{ role: "user", content: withDate(1, "Создай раздел Drafts") },
			{ role: "user", content: "Нет, раздел Archive" },
		]);
	});

	test("keeps reasoning for tool calls batched with model-requested compaction", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "go" },
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 2,
				content: "",
				contentPreview: "",
				reasoningContent: "R",
			},
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 3,
				toolCallId: "call-compact",
				name: "compact_context",
				arguments: {},
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 4,
				toolCallId: "call-compact",
				name: "compact_context",
				content: "{}",
				contentPreview: "{}",
				fullLength: 2,
				isError: false,
			},
			{ type: "context_compacted", turnId: "turn-1", ts: 5, summary: "summary", tailUserMessages: [] },
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 6,
				toolCallId: "call-read",
				name: "read_file",
				arguments: {},
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 7,
				toolCallId: "call-read",
				name: "read_file",
				content: "text",
				contentPreview: "text",
				fullLength: 4,
				isError: false,
			},
		];

		expect((await mapEvents(events)).slice(1)).toEqual([
			{ role: "user", content: "summary" },
			{
				role: "assistant",
				content: null,
				reasoning_content: "R",
				tool_calls: [{ id: "call-read", type: "function", function: { name: "read_file", arguments: "{}" } }],
			},
			{ role: "tool", tool_call_id: "call-read", content: "text" },
		]);
	});

	test("does not carry previous step reasoning over system compaction", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "go" },
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 2,
				content: "",
				contentPreview: "",
				reasoningContent: "R1",
			},
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 3,
				toolCallId: "call-1",
				name: "read_file",
				arguments: {},
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 4,
				toolCallId: "call-1",
				name: "read_file",
				content: "text",
				contentPreview: "text",
				fullLength: 4,
				isError: false,
			},
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 5,
				toolCallId: "compact-1",
				name: "compact_context",
				arguments: {},
				origin: "system",
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 6,
				toolCallId: "compact-1",
				name: "compact_context",
				content: "{}",
				contentPreview: "{}",
				fullLength: 2,
				isError: false,
			},
			{ type: "context_compacted", turnId: "turn-1", ts: 7, summary: "summary", tailUserMessages: [] },
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 8,
				toolCallId: "call-2",
				name: "read_file",
				arguments: {},
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 9,
				toolCallId: "call-2",
				name: "read_file",
				content: "text",
				contentPreview: "text",
				fullLength: 4,
				isError: false,
			},
		];

		const [, , assistant] = await mapEvents(events);
		expect(assistant).toEqual({
			role: "assistant",
			content: null,
			tool_calls: [{ id: "call-2", type: "function", function: { name: "read_file", arguments: "{}" } }],
		});
	});

	test("keeps reasoning-complete history after a turn broken mid-stream", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "Продолжи" },
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 2,
				content: "",
				contentPreview: "",
				reasoningContent: "R1",
			},
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 3,
				toolCallId: "call-1",
				name: "search_catalogs",
				arguments: {},
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 4,
				toolCallId: "call-1",
				name: "search_catalogs",
				content: "[]",
				contentPreview: "[]",
				fullLength: 2,
				isError: false,
			},
			{ type: "assistant_delta", turnId: "turn-1", ts: 5, content: "Уточню структуру" },
			{ type: "error", turnId: "turn-1", ts: 6, message: "network", errorType: AgentErrorType.Unexpected },
			{ type: "turn_finished", turnId: "turn-1", ts: 7, status: "failed" },
			{ type: "user_message", turnId: "turn-2", ts: 8, content: "Есть подключение" },
			{
				type: "tool_call_requested",
				turnId: "turn-2",
				ts: 9,
				toolCallId: "compact-1",
				name: "compact_context",
				arguments: {},
				origin: "system",
			},
			{
				type: "tool_result",
				turnId: "turn-2",
				ts: 10,
				toolCallId: "compact-1",
				name: "compact_context",
				content: "Failed to compact context",
				contentPreview: "Failed to compact context",
				fullLength: 25,
				isError: true,
			},
		];

		const assistants = (await mapEvents(events)).filter((message) => message.role === "assistant");
		expect(assistants).toEqual([
			{
				role: "assistant",
				content: null,
				reasoning_content: "R1",
				tool_calls: [
					{ id: "call-1", type: "function", function: { name: "search_catalogs", arguments: "{}" } },
				],
			},
		]);
	});

	test("does not duplicate streamed assistant text when tool call follows delta", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "find docs" },
			{ type: "assistant_delta", turnId: "turn-1", ts: 2, content: "План: ищу" },
			{ type: "assistant_message", turnId: "turn-1", ts: 3, content: "План: ищу", contentPreview: "План: ищу" },
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 4,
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
				content: "Нашёл документы",
				contentPreview: "Нашёл документы",
			},
			{ type: "turn_finished", turnId: "turn-1", ts: 6, status: "completed" },
		];

		expect(await mapEvents(events)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
			{ role: "user", content: withDate(1, "find docs") },
			{
				role: "assistant",
				content: "План: ищу",
				tool_calls: [
					{
						id: "call-1",
						type: "function",
						function: {
							name: "search_catalogs",
							arguments: '{"query":"docs"}',
						},
					},
				],
			},
			{ role: "tool", tool_call_id: "call-1", content: '{"hits":[]}' },
			{ role: "assistant", content: "Нашёл документы" },
		]);
	});

	test("maps tool call and result to assistant with tool_calls and tool message", async () => {
		const events: AgentEvent[] = [
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 1,
				toolCallId: "call-1",
				name: "search_catalogs",
				arguments: { query: "docs" },
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 2,
				toolCallId: "call-1",
				name: "search_catalogs",
				content: '{"hits":[]}',
				contentPreview: '{"hits":[]}',
				fullLength: 11,
				isError: false,
			},
			{ type: "turn_finished", turnId: "turn-1", ts: 3, status: "completed" },
		];

		expect(await mapEvents(events)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
			{
				role: "assistant",
				content: null,
				tool_calls: [
					{
						id: "call-1",
						type: "function",
						function: {
							name: "search_catalogs",
							arguments: '{"query":"docs"}',
						},
					},
				],
			},
			{ role: "tool", tool_call_id: "call-1", content: '{"hits":[]}' },
		]);
	});

	test("skips orphan tool_result without matching tool call", async () => {
		const events: AgentEvent[] = [
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 1,
				toolCallId: "call-orphan",
				name: "search_catalogs",
				contentPreview: "preview",
				fullLength: 7,
				isError: false,
			},
			{ type: "turn_finished", turnId: "turn-1", ts: 2, status: "completed" },
		];

		expect(await mapEvents(events)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
		]);
	});

	test("merges assistant_message with tool calls into one assistant message", async () => {
		const events: AgentEvent[] = [
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 1,
				content: "",
				contentPreview: "",
				reasoningContent: "tool-thoughts",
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

		expect(await mapEvents(events)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
			{
				role: "assistant",
				content: null,
				reasoning_content: "tool-thoughts",
				tool_calls: [
					{
						id: "call-1",
						type: "function",
						function: { name: "search_catalogs", arguments: "{}" },
					},
					{
						id: "call-2",
						type: "function",
						function: { name: "read_catalog_item", arguments: "{}" },
					},
				],
			},
			{ role: "tool", tool_call_id: "call-1", content: "ok-1" },
			{ role: "tool", tool_call_id: "call-2", content: "ok-2" },
		]);
	});

	test("includes reasoning_content on assistant_message and tool_call", async () => {
		const events: AgentEvent[] = [
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 1,
				content: "searching",
				contentPreview: "searching",
				reasoningContent: "tool-thoughts",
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
				contentPreview: "ok",
				fullLength: 2,
				isError: false,
			},
			{
				type: "assistant_message",
				turnId: "turn-1",
				ts: 4,
				content: "answer",
				contentPreview: "answer",
				reasoningContent: "final-thoughts",
			},
		];

		expect(await mapEvents(events)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
			{
				role: "assistant",
				content: "searching",
				reasoning_content: "tool-thoughts",
				tool_calls: [
					{
						id: "call-1",
						type: "function",
						function: { name: "search_catalogs", arguments: "{}" },
					},
				],
			},
			{ role: "tool", tool_call_id: "call-1", content: "ok" },
			{ role: "assistant", content: "answer", reasoning_content: "final-thoughts" },
		]);
	});

	test("repeats the date only in the first user message of a day", async () => {
		const day1 = Date.parse("2026-10-15T09:00:00");
		const day2 = Date.parse("2026-10-16T09:00:00");
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: day1, content: "first" },
			{ type: "turn_finished", turnId: "turn-1", ts: day1 + 1, status: "completed" },
			{ type: "user_message", turnId: "turn-2", ts: day1 + 60_000, content: "same day" },
			{ type: "turn_finished", turnId: "turn-2", ts: day1 + 60_001, status: "completed" },
			{ type: "user_message", turnId: "turn-3", ts: day2, content: "next day" },
		];

		const userMessages = (await mapEvents(events)).filter((message) => message.role === "user");

		expect(userMessages.map((message) => message.content)).toEqual([
			withDate(day1, "first"),
			"same day",
			withDate(day2, "next day"),
		]);
	});

	test("context_compacted resets prior history to system + tail + summary", async () => {
		const tailUser: Extract<AgentEvent, { type: "user_message" }> = {
			type: "user_message",
			turnId: "turn-1",
			ts: 1,
			content: "keep me",
		};
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "old request" },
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
			{
				type: "context_compacted",
				turnId: "turn-1",
				ts: 4,
				summary: "handoff summary",
				tailUserMessages: [tailUser],
			},
		];

		expect(await mapEvents(events)).toEqual([
			{ role: "system", content: await getSystemPrompt(defaultApp, defaultCtx) },
			{ role: "user", content: withDate(tailUser.ts, "keep me") },
			{ role: "user", content: "handoff summary" },
		]);
	});

	test("enriches user message with open context, attachments, and skill", async () => {
		const skill = {
			itemPath: "@skills/test-skill",
			catalogName: "docs",
			name: "test-skill",
			description: "Описание навыка",
			content: "Тело навыка для агента",
		};
		const app = {
			agentManager: {
				secrets: {
					refs: () => ({}),
				},
			},
			wm: {
				current: () => ({
					getCatalog: async () => ({
						name: "docs",
						props: { title: "Docs" },
						getRootCategory: () => ({
							type: ItemType.category,
							items: [],
							ref: { path: new Path("doc-root.yml") },
							getTitle: () => "Docs",
						}),
						getItemRefPath: (path: Path) => new Path("docs").join(path),
						findItemByItemPath: () => ({
							type: ItemType.article,
							ref: { path: new Path("docs/section/a.md") },
							logicPath: "docs/section/a",
							getTitle: () => "Title",
						}),
						getRootCategoryRef: () => ({ path: new Path("doc-root.yml") }),
						getRepositoryRelativePath: () => new Path("section/a.md"),
						getPathname: async () => "source/-/repo/branch/docs/section/a.md",
						customProviders: {
							agentResourcesProvider: {
								getSkills: async () => [skill],
								getSkillByItemPath: async (_app, _ctx, _commands, itemPath: string) =>
									itemPath === skill.itemPath ? skill : null,
								getSkillByName: async (_app, _ctx, _commands, skillName: string) =>
									skillName === skill.name ? skill : null,
								getSkillArticleByItemPath: async () => null,
								getSystemPrompt: async () => null,
							},
						},
					}),
				}),
			},
		} as never;

		const userEvent: Extract<AgentEvent, { type: "user_message" }> = {
			type: "user_message",
			turnId: "turn-1",
			ts: 1,
			content: "Проверь файл",
			openCatalogName: "docs",
			openItemPath: "section/a.md",
			useSkill: skill.name,
			attachments: [
				{
					originalFilename: "notes.txt",
					storagePath: "sessions/sess-1/attachments/notes.txt",
					size: 18,
					mime: "text/plain",
					handle: "a1",
				},
			],
		};
		const events: AgentEvent[] = [
			userEvent,
			{ type: "turn_finished", turnId: "turn-1", ts: 2, status: "completed" },
		];

		const enriched = await getUserMessage(app, defaultCtx, userEvent, [skill]);

		expect(await mapper.eventsToMessages(app, defaultCtx, defaultCommands, events, "docs")).toEqual([
			{ role: "system", content: await getSystemPrompt(app, defaultCtx, "docs", [skill]) },
			{ role: "user", content: enriched },
		]);
		expect(enriched).toContain(AGENT_PROMPT_MAP.openItemPreamble);
		expect(enriched).toContain(userEvent.openCatalogName);
		expect(enriched).toContain("section/a");
		expect(enriched).toContain(AGENT_PROMPT_MAP.attachmentsPreamble);
		expect(enriched).toContain("@attachments/a1");
		expect(enriched).toContain(SKILL_PROMPT_MAP.forcedSkillPreamble);
		expect(enriched).toContain(skill.content);
		expect(enriched).toContain(userEvent.content);
	});

	test("clears only the oversized argument values from finished turns", async () => {
		const huge = "x".repeat(40_000);
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "write article" },
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 2,
				toolCallId: "call-1",
				name: "write_catalog_item",
				arguments: { catalogName: "docs", itemPath: "guides/setup", content: huge },
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 3,
				toolCallId: "call-1",
				name: "write_catalog_item",
				content: huge,
				contentPreview: huge,
				fullLength: huge.length,
				isError: false,
			},
			{ type: "turn_finished", turnId: "turn-1", ts: 4, status: "completed" },
		];

		const messages = await mapEvents(events);
		const rawArguments = messages.find((m) => m.role === "assistant")?.tool_calls?.[0]?.function.arguments ?? "";

		expect(JSON.parse(rawArguments)).toEqual({
			catalogName: "docs",
			itemPath: "guides/setup",
			content: AGENT_PROMPT_MAP.toolCallCleared,
		});
		expect(messages.find((m) => m.role === "tool")?.content).toBe(AGENT_PROMPT_MAP.toolResultCleared);
	});

	test("stops clearing arguments as soon as the payload fits the threshold", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "write article" },
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 2,
				toolCallId: "call-1",
				name: "write_catalog_item",
				arguments: { itemPath: "guides/setup", content: "x".repeat(25_000), oldContent: "y".repeat(20_000) },
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 3,
				toolCallId: "call-1",
				name: "write_catalog_item",
				content: "ok",
				contentPreview: "ok",
				fullLength: 2,
				isError: false,
			},
			{ type: "turn_finished", turnId: "turn-1", ts: 4, status: "completed" },
		];

		const messages = await mapEvents(events);
		const rawArguments = messages.find((m) => m.role === "assistant")?.tool_calls?.[0]?.function.arguments ?? "";

		expect(JSON.parse(rawArguments)).toEqual({
			itemPath: "guides/setup",
			content: AGENT_PROMPT_MAP.toolCallCleared,
			oldContent: "y".repeat(20_000),
		});
	});

	test("keeps oversized tool payloads while their turn is still running", async () => {
		const huge = "x".repeat(40_000);
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "write article" },
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 2,
				toolCallId: "call-1",
				name: "write_catalog_item",
				arguments: { content: huge },
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 3,
				toolCallId: "call-1",
				name: "write_catalog_item",
				content: huge,
				contentPreview: huge,
				fullLength: huge.length,
				isError: false,
			},
		];

		const messages = await mapEvents(events);
		const rawArguments = messages.find((m) => m.role === "assistant")?.tool_calls?.[0]?.function.arguments ?? "";

		expect(JSON.parse(rawArguments)).toEqual({ content: huge });
		expect(messages.find((m) => m.role === "tool")?.content).toBe(huge);
	});

	test("keeps tool payloads under the threshold", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "read" },
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 2,
				toolCallId: "call-1",
				name: "read_file",
				arguments: { path: "small.md" },
			},
			{
				type: "tool_result",
				turnId: "turn-1",
				ts: 3,
				toolCallId: "call-1",
				name: "read_file",
				content: "small",
				contentPreview: "small",
				fullLength: 5,
				isError: false,
			},
			{ type: "turn_finished", turnId: "turn-1", ts: 4, status: "completed" },
		];

		const messages = await mapEvents(events);
		const rawArguments = messages.find((m) => m.role === "assistant")?.tool_calls?.[0]?.function.arguments ?? "";

		expect(JSON.parse(rawArguments)).toEqual({ path: "small.md" });
		expect(messages.find((m) => m.role === "tool")?.content).toBe("small");
	});
});

describe("toolsToLlmFormat", () => {
	test("maps ToolDefinition list to chat completion tools", () => {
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
				type: "function",
				function: {
					name: "search_catalogs",
					description: "Search in catalogs",
					parameters: {
						type: "object",
						properties: { query: { type: "string" } },
						required: ["query"],
						additionalProperties: false,
					},
				},
			},
		]);
	});
});

describe("OpenAiAgentLlmEventMapper reasoning effort", () => {
	const events: AgentEvent[] = [{ type: "user_message", turnId: "turn-1", ts: 1, content: "Hi" }];
	const createAdapter = (reasoningEffort?: string) =>
		new AgentLlmAdapter({
			kind: "enterpriseCloud",
			url: "https://example.test",
			audioUrl: "https://example.test/ai-agent/audio",
			model: "0",
			modelType: "openai",
			modelName: "deepseek-v4-flash",
			protocol: "openai-completions",
			reasoningEffort,
		});

	test("adds the selected reasoning effort as reasoning_effort", async () => {
		const result = await mapper.buildRequestBody(
			defaultApp,
			defaultCtx,
			defaultCommands,
			events,
			undefined,
			undefined,
			createAdapter("high"),
		);

		expect(result.body.reasoning_effort).toBe("high");
	});

	test("omits reasoning_effort when no reasoning effort is selected", async () => {
		const result = await mapper.buildRequestBody(
			defaultApp,
			defaultCtx,
			defaultCommands,
			events,
			undefined,
			undefined,
			createAdapter(),
		);

		expect(result.body).not.toHaveProperty("reasoning_effort");
	});

	test("does not send the selected reasoning effort in a simple request", () => {
		const result = mapper.buildSimpleRequestBody(createAdapter("high"), "system", "user");

		expect(result.body).not.toHaveProperty("reasoning_effort");
	});

	test("sends images as data urls after the prompt", () => {
		const result = mapper.buildImageRequestBody(createAdapter(), "what is it", [
			{ mime: "image/png", base64: "AAA" },
		]);

		expect(result.body).toEqual({
			model: "0",
			messages: [
				{
					role: "user",
					content: [
						{ type: "text", text: "what is it" },
						{ type: "image_url", image_url: { url: "data:image/png;base64,AAA" } },
					],
				},
			],
			stream: true,
			stream_options: { include_usage: true },
		});
	});
});
