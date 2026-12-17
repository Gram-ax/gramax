import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { AgentLlmClient } from "../llm";
import type { AgentEvent } from "./events";
import { runAgentTurn } from "./loop";

jest.mock("../mcp/toolPreview", () => ({ buildToolPreview: async () => undefined }));

type Completion = { content?: string; tool_calls?: { id: string; type: "function"; function: object }[] };

const turnId = "turn-1";
const steer: AgentEvent = { type: "user_message", turnId, ts: 100, content: "only in Gramax" };

function createLoop(completions: Completion[], pushedByCall: AgentEvent[][]) {
	const events: AgentEvent[] = [
		{ type: "user_message", turnId, ts: 1, content: "find docs" },
		{ type: "catalog_snapshot", turnId, ts: 2, content: "Available catalogs: docs" },
	];
	const requests: AgentEvent[][] = [];
	const getTools = jest.fn().mockReturnValue([]);
	const app = {
		agentManager: {
			toolRegistry: {
				getTools,
				policy: { beforeToolCall: async () => ({ decision: "allow" }) },
				executeTool: async () => ({ ok: true, data: { hits: [] } }),
			},
			sessions: { get: () => undefined, fileHandles: () => undefined },
		},
	} as unknown as Application;
	const llmClient = {
		adapter: { endpoint: {} },
		mapper: {
			buildRequestBody: async (_app: unknown, _ctx: unknown, _commands: unknown, history: AgentEvent[]) => {
				requests.push([...history]);
				return {};
			},
		},
		chat: { streamIteration: async () => completions.shift() ?? { content: "done" } },
	} as unknown as AgentLlmClient;
	const takePushedMessages = jest.fn(async () => pushedByCall.shift() ?? []);

	const run = () =>
		runAgentTurn({
			turnId,
			sessionId: "session-1",
			app,
			ctx: {} as Context,
			commands: {} as CommandTree,
			llmClient,
			events,
			takePushedMessages,
			callbacks: { onEvent: (event) => events.push(event) },
		});

	return { run, events, requests, getTools, takePushedMessages };
}

const searchCall = { id: "call-1", type: "function" as const, function: { name: "search", arguments: "{}" } };

describe("runAgentTurn pushed messages", () => {
	test("a pushed message lands after the tool results and before the next request", async () => {
		const loop = createLoop([{ content: "Searching", tool_calls: [searchCall] }, { content: "Found" }], [[steer]]);

		await loop.run();

		expect(loop.events.map((event) => event.type)).toEqual([
			"user_message",
			"catalog_snapshot",
			"assistant_message",
			"tool_call_requested",
			"tool_result",
			"user_message",
			"assistant_message",
		]);
		expect(loop.requests[1].at(-1)).toBe(steer);
	});

	test("a pushed message keeps the turn going after an answer without tool calls", async () => {
		const loop = createLoop([{ content: "Here you go" }, { content: "Narrowed down" }], [[steer]]);

		await loop.run();

		expect(loop.requests).toHaveLength(2);
		expect(loop.requests[1].at(-1)).toBe(steer);
		expect(loop.events.at(-1)).toMatchObject({ type: "assistant_message", content: "Narrowed down" });
	});

	test("the tools are rebuilt for the pushed message", async () => {
		const loop = createLoop([{ content: "Here you go" }], [[steer]]);

		await loop.run();

		expect(loop.getTools).toHaveBeenCalledTimes(2);
	});

	test("without pushed messages the turn ends on the first answer", async () => {
		const loop = createLoop([{ content: "Here you go" }], []);

		await loop.run();

		expect(loop.requests).toHaveLength(1);
		expect(loop.takePushedMessages).toHaveBeenCalledTimes(1);
		expect(loop.getTools).toHaveBeenCalledTimes(1);
	});
});
