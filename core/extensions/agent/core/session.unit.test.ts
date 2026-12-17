import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { randomUUID } from "crypto";
import type { AgentLlmClient } from "../llm/agentLlmClient";
import { agentConfig } from "./agentConfig";
import { AgentError, AgentErrorType } from "./agentError";
import { ContextCompactor } from "./compaction";
import type { AgentEvent } from "./events";
import { runAgentTurn } from "./loop";
import { AgentSession, type AgentUserMessageInput } from "./session";

jest.mock("./loop", () => ({ runAgentTurn: jest.fn(async () => {}) }));
jest.mock("../prompts", () => ({
	...jest.requireActual("../prompts"),
	getCurrentContextDescription: jest.fn().mockResolvedValue(""),
	getCatalogSwitchDescription: jest.fn(async (_app, _ctx, _commands, catalogName?: string) =>
		catalogName ? `switched to ${catalogName}` : "switched home",
	),
}));

function userInput(text: string, llmClient: AgentLlmClient): AgentUserMessageInput {
	return {
		text,
		attachments: [],
		llmClient,
		ctx: {} as Context,
		commands: {} as CommandTree,
	};
}

function createSession(events: AgentEvent[] = []): AgentSession {
	const session = new AgentSession("session-1", "");
	session.events = events;
	return session;
}

const clearingLimit = agentConfig.toolPayloadMaxTokens * agentConfig.charsPerTokenEstimate;

function toolPair(turnId: string, contentLength: number, argsLength: number): AgentEvent[] {
	const content = "x".repeat(contentLength);
	return [
		{
			type: "tool_call_requested",
			turnId,
			ts: 1,
			toolCallId: `${turnId}-call`,
			name: "read_file",
			arguments: { body: "y".repeat(argsLength) },
		},
		{
			type: "tool_result",
			turnId,
			ts: 2,
			toolCallId: `${turnId}-call`,
			name: "read_file",
			content,
			contentPreview: content,
			fullLength: content.length,
			isError: false,
		},
	];
}

describe("AgentSession.updateUsage", () => {
	test("accumulates session tokens and tracks last prompt context usage", () => {
		const session = createSession();

		session.updateUsage(100, 150, 40, 60, 10_000);
		session.updateUsage(200, 250, 10, 20, 10_000);

		expect(session.usage).toMatchObject({
			totalUsage: 400,
			lastTurnUsage: 400,
			cacheHitTokens: 50,
			cacheMissTokens: 80,
			contextTokensUsed: 200,
			contextWindowTokens: 10_000,
			contextUsagePercent: 2,
		});
	});

	test("caps contextUsagePercent at 100", () => {
		const session = createSession();
		session.updateUsage(5000, 100, 0, 0, 1000);
		expect(session.usage.contextUsagePercent).toBe(100);
	});

	test("does not change contextUsagePercent without prompt tokens or window size", () => {
		const session = createSession();
		session.usage.contextUsagePercent = 42;

		session.updateUsage(0, 100, 0, 0, 10_000);
		expect(session.usage.contextUsagePercent).toBe(42);

		session.updateUsage(500, 100, 0, 0, 0);
		expect(session.usage.contextUsagePercent).toBe(42);
	});
});

describe("AgentSession.lastAssistantReply", () => {
	test("returns empty when there is no assistant_message", () => {
		expect(createSession().lastAssistantReply()).toBe("");
		expect(
			createSession([
				{ type: "user_message", turnId: "turn-1", ts: 1, content: "hi" },
				{ type: "assistant_delta", turnId: "turn-1", ts: 2, content: "streaming" },
			]).lastAssistantReply(),
		).toBe("");
	});

	test("returns last assistant_message, ignoring deltas and errors", () => {
		const session = createSession([
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "hi" },
			{ type: "assistant_message", turnId: "turn-1", ts: 2, content: "first", contentPreview: "first" },
			{ type: "assistant_delta", turnId: "turn-2", ts: 3, content: "partial" },
			{ type: "error", turnId: "turn-2", ts: 4, message: "fail", errorType: AgentErrorType.Unexpected },
			{ type: "assistant_message", turnId: "turn-2", ts: 5, content: "second", contentPreview: "second" },
		]);

		expect(session.lastAssistantReply()).toBe("second");
	});
});

describe("AgentSession.updateUsageAfterTurn", () => {
	function sessionWithOversizedTurn(promptTokens: number, contextWindowTokens = 10_000): AgentSession {
		const session = createSession(toolPair("turn-1", clearingLimit + 90_000, 10));
		session.updateUsage(promptTokens, promptTokens, 0, 0, contextWindowTokens);
		return session;
	}

	test("subtracts cleared tokens and recomputes percent on a completed turn", () => {
		const session = sessionWithOversizedTurn(50_000, 100_000);

		session.updateUsageAfterTurn("turn-1", "completed");

		const { contextTokensUsed, contextUsagePercent } = session.usage;
		expect(contextTokensUsed).toBeLessThan(50_000);
		expect(contextTokensUsed).toBeGreaterThan(0);
		expect(contextUsagePercent).toBeCloseTo((contextTokensUsed / 100_000) * 100);
		expect(session.usage).toMatchObject({ totalUsage: 50_000, lastTurnUsage: 50_000 });
	});

	test("keeps the reported counter on a cancelled turn", () => {
		const session = sessionWithOversizedTurn(9000);

		session.updateUsageAfterTurn("turn-1", "cancelled");

		expect(session.usage).toMatchObject({ contextTokensUsed: 9000, contextUsagePercent: 90 });
	});

	test("keeps the reported counter on a failed turn", () => {
		const session = sessionWithOversizedTurn(9000);

		session.updateUsageAfterTurn("turn-1", "failed");

		expect(session.usage).toMatchObject({ contextTokensUsed: 9000, contextUsagePercent: 90 });
	});

	test("keeps the reported counter when nothing was cleared", () => {
		const session = createSession(toolPair("turn-1", 100, 100));
		session.updateUsage(9000, 9000, 0, 0, 10_000);

		session.updateUsageAfterTurn("turn-1", "completed");

		expect(session.usage).toMatchObject({ contextTokensUsed: 9000, contextUsagePercent: 90 });
	});

	test("never goes below zero", () => {
		const session = sessionWithOversizedTurn(100);

		session.updateUsageAfterTurn("turn-1", "completed");

		expect(session.usage.contextTokensUsed).toBe(0);
		expect(session.usage.contextUsagePercent).toBe(0);
	});
});

describe("ContextCompactor.clearedContextTokens", () => {
	test("is zero while every payload fits the limit", () => {
		const events = toolPair("turn-1", 100, 100);
		expect(ContextCompactor.clearedContextTokens(events, "turn-1")).toBe(0);
	});

	test("counts only payloads of the finished turn", () => {
		const events = [...toolPair("turn-1", clearingLimit + 900, 10), ...toolPair("turn-2", clearingLimit + 900, 10)];

		const cleared = ContextCompactor.clearedContextTokens(events, "turn-1");

		expect(cleared).toBeGreaterThan(0);
		expect(cleared).toBe(
			ContextCompactor.clearedContextTokens(toolPair("turn-1", clearingLimit + 900, 10), "turn-1"),
		);
	});

	test("ignores payloads dropped by an earlier compaction", () => {
		const events: AgentEvent[] = [
			...toolPair("turn-1", clearingLimit + 900, 10),
			{ type: "context_compacted", turnId: "turn-1", ts: 3, summary: "summary", tailUserMessages: [] },
			...toolPair("turn-1", 100, 100),
		];

		expect(ContextCompactor.clearedContextTokens(events, "turn-1")).toBe(0);
	});

	test("counts the failed turn's payloads once its retry completes", () => {
		const events: AgentEvent[] = [
			...toolPair("turn-1", clearingLimit + 900, 10),
			{ type: "turn_finished", turnId: "turn-1", ts: 3, status: "failed" },
			{ type: "turn_retried", turnId: "turn-2", ts: 4 },
			...toolPair("turn-2", 100, 100),
			{ type: "turn_finished", turnId: "turn-2", ts: 5, status: "completed" },
		];

		expect(ContextCompactor.clearedContextTokens(events, "turn-2")).toBe(
			ContextCompactor.clearedContextTokens(toolPair("turn-1", clearingLimit + 900, 10), "turn-1"),
		);
	});
});

describe("ContextCompactor.finishedTurnIds", () => {
	const failed = (turnId: string): AgentEvent => ({ type: "turn_finished", turnId, ts: 3, status: "failed" });
	const retried = (turnId: string): AgentEvent => ({ type: "turn_retried", turnId, ts: 4 });

	test("keeps a failed turn open while its retry runs", () => {
		const events = [
			...toolPair("turn-1", 10, 10),
			failed("turn-1"),
			retried("turn-2"),
			...toolPair("turn-2", 10, 10),
		];

		expect(ContextCompactor.finishedTurnIds(events)).toEqual(new Set());
	});

	test("finishes every attempt once the last retry finishes", () => {
		const events = [
			...toolPair("turn-1", 10, 10),
			failed("turn-1"),
			retried("turn-2"),
			failed("turn-2"),
			retried("turn-3"),
			{ type: "turn_finished", turnId: "turn-3", ts: 5, status: "completed" } as AgentEvent,
		];

		expect(ContextCompactor.finishedTurnIds(events)).toEqual(new Set(["turn-1", "turn-2", "turn-3"]));
	});

	test("finishes a failed turn that was not retried", () => {
		const events: AgentEvent[] = [
			...toolPair("turn-1", 10, 10),
			failed("turn-1"),
			{ type: "user_message", turnId: "turn-2", ts: 5, content: "next" },
		];

		expect(ContextCompactor.finishedTurnIds(events)).toEqual(new Set(["turn-1"]));
	});
});

describe("AgentSession.closeInterruptedTurn", () => {
	test("closes a processing turn without a live run", () => {
		const session = createSession([{ type: "user_message", turnId: "turn-1", ts: 1, content: "hi" }]);
		session.processing = true;

		expect(session.closeInterruptedTurn()).toBe(true);
		expect(session.processing).toBe(false);
		expect(session.events.at(-1)).toMatchObject({
			type: "turn_finished",
			turnId: "turn-1",
			status: "cancelled",
		});
	});

	test("does nothing when the session is idle", () => {
		const events: AgentEvent[] = [{ type: "user_message", turnId: "turn-1", ts: 1, content: "hi" }];
		const session = createSession([...events]);

		expect(session.closeInterruptedTurn()).toBe(false);
		expect(session.events).toEqual(events);
	});

	test("does not add a second turn_finished", () => {
		const session = createSession([
			{ type: "user_message", turnId: "turn-1", ts: 1, content: "hi" },
			{ type: "turn_finished", turnId: "turn-1", ts: 2, status: "completed" },
		]);
		session.processing = true;

		expect(session.closeInterruptedTurn()).toBe(true);
		expect(session.events.filter((e) => e.type === "turn_finished")).toHaveLength(1);
	});
});

describe("AgentSession.fromSnapshot", () => {
	test("marks system compaction calls saved before origin existed", () => {
		const events: AgentEvent[] = [
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 1,
				toolCallId: "compact-3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f",
				name: "compact_context",
				arguments: {},
			},
			{
				type: "tool_call_requested",
				turnId: "turn-1",
				ts: 2,
				toolCallId: "call-1",
				name: "compact_context",
				arguments: {},
			},
		];

		const restored = AgentSession.fromSnapshot({ ...createSession(events).toSnapshot() });

		expect(restored.events.map((event) => event.type === "tool_call_requested" && event.origin)).toEqual([
			"system",
			undefined,
		]);
	});

	test("restores the snapshot as stored, without closing an interrupted turn", () => {
		const snapshot = createSession([{ type: "user_message", turnId: "turn-1", ts: 1, content: "hi" }]).toSnapshot();
		snapshot.processing = true;

		const restored = AgentSession.fromSnapshot(snapshot);

		expect(restored.processing).toBe(true);
		expect(restored.activeRunController).toBeNull();
		expect(restored.events.at(-1)).toMatchObject({ type: "user_message", turnId: "turn-1" });
	});
});

describe("AgentSession.fileHandles", () => {
	const target = {
		kind: "resource",
		catalogName: "docs",
		articleItemPath: "guides/setup",
		resourceName: "Отчёт — итог.txt",
	} as const;
	const [, result] = toolPair("t1", 1, 1);

	test("survives a snapshot round trip through the events only", () => {
		const session = createSession([{ ...result, files: [{ handle: "r1", target }] } as AgentEvent]);
		expect(session.fileHandles.resolve("@resources/r1")).toEqual(target);

		const snapshot = session.toSnapshot();
		expect(snapshot).not.toHaveProperty("_fileHandles");
		const restored = AgentSession.fromSnapshot(JSON.parse(JSON.stringify(snapshot)));
		expect(restored.fileHandles.resolve("@resources/r1")).toEqual(target);
	});

	test("numbers attachments of a session saved before numbers when it is loaded", () => {
		const legacy: AgentEvent = {
			type: "user_message",
			turnId: "t0",
			ts: 0,
			content: "",
			attachments: [
				{
					originalFilename: "Отчёт (1).pdf",
					storagePath: "sessions/s1/attachments/Отчёт (1).pdf",
					size: 1,
					mime: "application/pdf",
				},
			],
		};
		const restored = AgentSession.fromSnapshot({ ...createSession([legacy]).toSnapshot() });
		expect(restored.fileHandles.resolve("@attachments/a1")).toEqual({
			kind: "attachment",
			storagePath: "sessions/s1/attachments/Отчёт (1).pdf",
			filename: "Отчёт (1).pdf",
		});
	});
});

describe("AgentSession.retryLastTurn", () => {
	const userEvent: AgentEvent = { type: "user_message", turnId: "turn-1", ts: 1, content: "hi" };
	const errorEvent: AgentEvent = {
		type: "error",
		turnId: "turn-1",
		ts: 2,
		message: "down",
		errorType: AgentErrorType.ServiceUnavailable,
	};
	const failedEvent: AgentEvent = { type: "turn_finished", turnId: "turn-1", ts: 3, status: "failed" };

	const createApp = () => {
		const update = jest.fn(async () => {});
		const getSessionMeta = jest.fn(async () => ({ active: false }));
		const agentManager = { sessions: { update }, browserHost: { getSessionMeta } };
		return { app: { agentManager } as unknown as Application, update };
	};

	const originalCrypto = globalThis.crypto;

	beforeEach(() => {
		jest.mocked(runAgentTurn).mockClear();
		Object.defineProperty(globalThis, "crypto", { value: { randomUUID: () => "retry" }, configurable: true });
	});

	afterAll(() => Object.defineProperty(globalThis, "crypto", { value: originalCrypto, configurable: true }));

	test("runs a new turn over the existing history without adding a user message", async () => {
		const session = createSession([userEvent, errorEvent, failedEvent]);
		const { app, update } = createApp();

		await session.retryLastTurn({} as AgentLlmClient, app, {} as Context, {} as CommandTree);
		await session.runChain;

		expect(update).toHaveBeenCalledWith("session-1");
		expect(runAgentTurn).toHaveBeenCalledTimes(1);
		const { turnId, events } = jest.mocked(runAgentTurn).mock.calls[0][0];
		expect(turnId).not.toBe("turn-1");
		expect(events.filter((event) => event.type === "user_message")).toHaveLength(1);
		expect(events).toContainEqual(expect.objectContaining({ type: "turn_retried", turnId }));
		expect(session.processing).toBe(false);
	});

	test("sends the failed turn's oversized tool result whole to the retry", async () => {
		const oversized = clearingLimit + 900;
		const session = createSession([userEvent, ...toolPair("turn-1", oversized, 10), errorEvent, failedEvent]);
		const { app } = createApp();
		let sentContent: string | undefined;
		jest.mocked(runAgentTurn).mockImplementationOnce(async ({ events }) => {
			const toolResult = events.find((event) => event.type === "tool_result");
			if (toolResult?.type !== "tool_result") return;
			sentContent = ContextCompactor.toModelContent(toolResult, ContextCompactor.finishedTurnIds(events));
		});

		await session.retryLastTurn({} as AgentLlmClient, app, {} as Context, {} as CommandTree);
		await session.runChain;

		expect(sentContent).toHaveLength(oversized);
	});

	test("does nothing while a turn is processing", async () => {
		const session = createSession([userEvent]);
		session.processing = true;
		const { app, update } = createApp();

		await session.retryLastTurn({} as AgentLlmClient, app, {} as Context, {} as CommandTree);
		await session.runChain;

		expect(update).not.toHaveBeenCalled();
		expect(runAgentTurn).not.toHaveBeenCalled();
	});

	test("does not rerun a turn that already completed", async () => {
		const session = createSession([
			userEvent,
			errorEvent,
			failedEvent,
			{ type: "turn_retried", turnId: "turn-2", ts: 4 },
			{ type: "turn_finished", turnId: "turn-2", ts: 5, status: "completed" },
		]);
		const { app, update } = createApp();

		await session.retryLastTurn({} as AgentLlmClient, app, {} as Context, {} as CommandTree);
		await session.runChain;

		expect(update).not.toHaveBeenCalled();
		expect(runAgentTurn).not.toHaveBeenCalled();
	});
});

describe("AgentSession title", () => {
	test("uses attachment filenames when the first message has no text", async () => {
		const session = createSession();
		const buildSimpleRequestBody = jest.fn((_adapter: unknown, _systemPrompt: string, _content: string) => ({}));
		const app = {
			agentManager: {
				sessions: { update: jest.fn(async () => {}), resolveBrowserAllowed: () => false },
				browserHost: { getSessionMeta: async () => ({ active: false }) },
			},
		} as unknown as Application;
		const llmClient = {
			mapper: { buildSimpleRequestBody },
			chat: { streamIteration: jest.fn().mockResolvedValue({ content: "" }) },
		} as unknown as AgentLlmClient;
		const attachment = {
			originalFilename: "diagram.png",
			storagePath: "sessions/session-1/files/diagram.png",
			size: 1,
			mime: "image/png",
			handle: "a1",
		};

		await session.submitUserMessage({ ...userInput("", llmClient), attachments: [attachment] }, app);
		await session.runChain;
		await new Promise((resolve) => setTimeout(resolve));

		expect(session.title).toBe("diagram.png");
		expect(buildSimpleRequestBody.mock.calls[0][2]).toBe("diagram.png");
	});
});

describe("AgentSession.errors", () => {
	const runAgentTurnMock = runAgentTurn as jest.MockedFunction<typeof runAgentTurn>;
	const app = {
		agentManager: {
			sessions: { update: jest.fn(), resolveBrowserAllowed: () => false },
			browserHost: { getSessionMeta: async () => ({ active: false }) },
		},
	} as unknown as Application;
	const llmClient = {
		mapper: { buildSimpleRequestBody: () => ({}) },
		chat: { streamIteration: jest.fn().mockResolvedValue({ content: "title" }) },
	} as unknown as AgentLlmClient;
	const previousMessage: AgentEvent = { type: "user_message", turnId: "turn-0", ts: 0, content: "hi" };

	const originalRandomUUID = Object.getOwnPropertyDescriptor(globalThis.crypto, "randomUUID");

	beforeAll(() => {
		Object.defineProperty(globalThis.crypto, "randomUUID", { value: randomUUID, configurable: true });
	});

	afterAll(() => {
		if (originalRandomUUID) Object.defineProperty(globalThis.crypto, "randomUUID", originalRandomUUID);
		else delete (globalThis.crypto as Partial<Crypto>).randomUUID;
	});

	async function sendMessage(session: AgentSession, client = llmClient) {
		await session.submitUserMessage(userInput("hello", client), app);
		await session.runChain;
	}

	test("records an error event emitted by the agent loop", async () => {
		const session = createSession([previousMessage]);
		runAgentTurnMock.mockImplementationOnce(async ({ turnId, callbacks }) => {
			callbacks.onEvent({
				type: "error",
				turnId,
				ts: 42,
				message: "Agent step limit exceeded (10)",
				errorType: AgentErrorType.MaxStepsExceeded,
			});
		});

		await sendMessage(session);

		expect(session.errors).toEqual([
			{
				ts: 42,
				turnId: expect.any(String),
				errorType: AgentErrorType.MaxStepsExceeded,
				message: "Agent step limit exceeded (10)",
			},
		]);
	});

	test("records an LLM request failure and keeps it in the timeline", async () => {
		const session = createSession([previousMessage]);
		runAgentTurnMock.mockRejectedValueOnce(new AgentError(AgentErrorType.Unexpected, "upstream is down", 502));

		await sendMessage(session);

		const turnId = session.events.at(-1)?.turnId;
		expect(session.errors).toEqual([
			{
				ts: expect.any(Number),
				turnId,
				errorType: AgentErrorType.Unexpected,
				message: "upstream is down",
				status: 502,
			},
		]);
		expect(session.events).toContainEqual(expect.objectContaining({ type: "error", message: "upstream is down" }));
	});

	test("records a failed title request without adding it to the timeline", async () => {
		const session = createSession();
		runAgentTurnMock.mockResolvedValueOnce(undefined);
		const failingClient = {
			...llmClient,
			chat: { streamIteration: jest.fn().mockRejectedValue(new Error("ECONNRESET")) },
		} as unknown as AgentLlmClient;

		await sendMessage(session, failingClient);
		await new Promise((resolve) => setTimeout(resolve));

		expect(session.errors).toEqual([
			{
				ts: expect.any(Number),
				turnId: expect.any(String),
				errorType: AgentErrorType.Unexpected,
				message: "ECONNRESET",
			},
		]);
		expect(session.events.some((event) => event.type === "error")).toBe(false);
	});

	test("keeps only the latest errors", async () => {
		const session = createSession([previousMessage]);
		const total = agentConfig.maxSessionErrors + 1;
		for (let i = 0; i < total; i++) {
			runAgentTurnMock.mockRejectedValueOnce(new Error(`failure ${i}`));
			await sendMessage(session);
		}

		expect(session.errors).toHaveLength(agentConfig.maxSessionErrors);
		expect(session.errors[0].message).toBe("failure 1");
		expect(session.errors.at(-1)?.message).toBe(`failure ${total - 1}`);
	});

	test("keeps errors out of the saved snapshot", () => {
		const session = createSession();
		session.errors.push({
			ts: 1,
			turnId: "turn-1",
			errorType: AgentErrorType.NetworkError,
			message: "fetch failed",
		});

		expect(session.toSnapshot()).not.toHaveProperty("errors");
		expect(AgentSession.fromSnapshot(session.toSnapshot()).errors).toEqual([]);
	});

	test("does not record tool errors", async () => {
		const session = createSession([previousMessage]);
		runAgentTurnMock.mockImplementationOnce(async ({ turnId, callbacks }) => {
			callbacks.onEvent({
				type: "tool_result",
				turnId,
				ts: 1,
				toolCallId: "call-1",
				name: "read_file",
				content: "not found",
				contentPreview: "not found",
				fullLength: 9,
				isError: true,
			});
		});

		await sendMessage(session);

		expect(session.errors).toEqual([]);
	});
});

describe("AgentSession message queue", () => {
	const runAgentTurnMock = runAgentTurn as jest.MockedFunction<typeof runAgentTurn>;
	const llmClient = {
		mapper: { buildSimpleRequestBody: () => ({}) },
		chat: { streamIteration: jest.fn().mockResolvedValue({ content: "title" }) },
	} as unknown as AgentLlmClient;
	const app = {
		agentManager: {
			sessions: { update: jest.fn(), resolveBrowserAllowed: () => false },
			browserHost: { getSessionMeta: async () => ({ active: false }) },
		},
	} as unknown as Application;
	const previousMessage: AgentEvent = { type: "user_message", turnId: "turn-0", ts: 0, content: "hi" };
	const originalRandomUUID = Object.getOwnPropertyDescriptor(globalThis.crypto, "randomUUID");

	beforeAll(() => {
		Object.defineProperty(globalThis.crypto, "randomUUID", { value: randomUUID, configurable: true });
	});

	afterAll(() => {
		if (originalRandomUUID) Object.defineProperty(globalThis.crypto, "randomUUID", originalRandomUUID);
		else delete (globalThis.crypto as Partial<Crypto>).randomUUID;
	});

	afterEach(() => runAgentTurnMock.mockReset().mockResolvedValue(undefined));

	function holdTurns() {
		const releases: (() => void)[] = [];
		runAgentTurnMock.mockImplementation(() => new Promise<void>((resolve) => releases.push(resolve)));
		return {
			releaseNext: async () => {
				releases.shift()?.();
				await flush();
			},
			started: () => releases.length,
		};
	}

	const flush = () => new Promise((resolve) => setTimeout(resolve));

	const userTexts = (session: AgentSession) =>
		session.events.flatMap((event) => (event.type === "user_message" ? [event.content] : []));

	test("a message sent during a turn waits in the queue instead of the timeline", async () => {
		holdTurns();
		const session = createSession([previousMessage]);

		await expect(session.submitUserMessage(userInput("first", llmClient), app)).resolves.toEqual({ queued: false });
		await expect(session.submitUserMessage(userInput("second", llmClient), app)).resolves.toEqual({ queued: true });

		expect(userTexts(session)).toEqual(["hi", "first"]);
		expect(session.queue.map((message) => message.text)).toEqual(["second"]);
	});

	test("queued messages start their own turns one by one in FIFO order", async () => {
		const turns = holdTurns();
		const session = createSession([previousMessage]);
		await session.submitUserMessage(userInput("first", llmClient), app);
		await session.submitUserMessage(userInput("second", llmClient), app);
		await session.submitUserMessage(userInput("third", llmClient), app);
		await flush();

		await turns.releaseNext();
		expect(userTexts(session)).toEqual(["hi", "first", "second"]);
		expect(session.processing).toBe(true);

		await turns.releaseNext();
		await turns.releaseNext();
		expect(userTexts(session)).toEqual(["hi", "first", "second", "third"]);
		expect(session.queue).toEqual([]);
		expect(session.processing).toBe(false);
	});

	test("keeps polling and accepts follow-ups in order while saving the previous turn", async () => {
		const turns = holdTurns();
		const session = createSession([previousMessage]);
		let finishSaving!: () => void;
		const saving = new Promise<void>((resolve) => {
			finishSaving = resolve;
		});
		const update = jest
			.fn()
			.mockResolvedValue(undefined)
			.mockResolvedValueOnce(undefined)
			.mockReturnValueOnce(saving);
		const savingApp = {
			agentManager: { ...app.agentManager, sessions: { update, resolveBrowserAllowed: () => false } },
		} as unknown as Application;
		await session.submitUserMessage(userInput("first", llmClient), savingApp);
		await session.submitUserMessage(userInput("second", llmClient), savingApp);

		await turns.releaseNext();
		expect(update).toHaveBeenCalledTimes(2);
		expect(session.processing).toBe(true);
		await expect(session.submitUserMessage(userInput("third", llmClient), savingApp)).resolves.toEqual({
			queued: true,
		});

		finishSaving();
		await flush();
		await turns.releaseNext();
		await turns.releaseNext();
		expect(userTexts(session)).toEqual(["hi", "first", "second", "third"]);
		expect(session.processing).toBe(false);
	});

	test("a cancelled turn with a taken queue starts nothing", async () => {
		const turns = holdTurns();
		const session = createSession([previousMessage]);
		await session.submitUserMessage(userInput("first", llmClient), app);
		await session.submitUserMessage(userInput("second", llmClient), app);
		await flush();

		expect(session.takeQueue().map((message) => message.text)).toEqual(["second"]);
		session.activeRunController?.abort();
		await turns.releaseNext();

		expect(userTexts(session)).toEqual(["hi", "first"]);
		expect(turns.started()).toBe(0);
		expect(session.processing).toBe(false);
	});

	test("pushing a message moves it to the head of the queue", async () => {
		holdTurns();
		const session = createSession([previousMessage]);
		await session.submitUserMessage(userInput("first", llmClient), app);
		await session.submitUserMessage(userInput("second", llmClient), app);
		await session.submitUserMessage(userInput("third", llmClient), app);
		const third = session.queue[1];

		expect(session.pushQueued(third.id)).toBe(true);

		expect(session.queue.map((message) => [message.text, message.pushed])).toEqual([
			["third", true],
			["second", false],
		]);
	});

	test("a removed message never reaches the model", async () => {
		const turns = holdTurns();
		const session = createSession([previousMessage]);
		await session.submitUserMessage(userInput("first", llmClient), app);
		await session.submitUserMessage(userInput("second", llmClient), app);
		await flush();

		const [second] = session.queue;
		expect(session.removeQueued(second.id)).toBe(second);
		await turns.releaseNext();

		expect(userTexts(session)).toEqual(["hi", "first"]);
		expect(session.processing).toBe(false);
	});

	test("the turn takes pushed messages under its own turn id", async () => {
		const turns = holdTurns();
		const session = createSession([previousMessage]);
		await session.submitUserMessage(userInput("first", llmClient), app);
		await session.submitUserMessage(userInput("steer", llmClient), app);
		await session.submitUserMessage(userInput("later", llmClient), app);
		await flush();
		session.pushQueued(session.queue[0].id);

		const { turnId, takePushedMessages } = runAgentTurnMock.mock.calls[0][0];
		const taken = await takePushedMessages();

		expect(taken).toEqual([expect.objectContaining({ type: "user_message", turnId, content: "steer" })]);
		expect(session.queue.map((message) => message.text)).toEqual(["later"]);
		await expect(takePushedMessages()).resolves.toEqual([]);
		await turns.releaseNext();
	});

	test("takes direct and promoted steering messages in the order they were marked", async () => {
		const turns = holdTurns();
		const session = createSession([previousMessage]);
		await session.submitUserMessage(userInput("first", llmClient), app);
		await session.submitUserMessage(userInput("later", llmClient), app);
		await session.submitUserMessage(userInput("promoted", llmClient), app);
		const promoted = session.queue[1];
		await session.submitUserMessage(
			{ ...userInput("steer first", llmClient), openCatalogName: "first" },
			app,
			true,
		);
		session.pushQueued(promoted.id);
		await session.submitUserMessage({ ...userInput("steer last", llmClient), openCatalogName: "last" }, app, true);
		await flush();

		const { turnId, takePushedMessages } = runAgentTurnMock.mock.calls[0][0];
		await expect(takePushedMessages()).resolves.toEqual([
			expect.objectContaining({ type: "user_message", turnId, content: "steer first" }),
			expect.objectContaining({ type: "user_message", turnId, content: "promoted" }),
			expect.objectContaining({ type: "user_message", turnId, content: "steer last" }),
		]);
		expect(session.openCatalogName).toBe("last");
		expect(session.queue.map((message) => message.text)).toEqual(["later"]);
		await turns.releaseNext();
		await turns.releaseNext();
	});

	test("keeps the queue out of the saved snapshot", async () => {
		holdTurns();
		const session = createSession([previousMessage]);
		await session.submitUserMessage(userInput("first", llmClient), app);
		await session.submitUserMessage(userInput("second", llmClient), app);

		expect(session.toSnapshot()).not.toHaveProperty("queue");
		expect(AgentSession.fromSnapshot(session.toSnapshot()).queue).toEqual([]);
	});
});

describe("AgentSession catalog switch", () => {
	const app = {
		agentManager: {
			sessions: { update: jest.fn(), resolveBrowserAllowed: () => false },
			browserHost: { getSessionMeta: async () => ({ active: false }) },
		},
	} as unknown as Application;
	const llmClient = {
		mapper: { buildSimpleRequestBody: () => ({}) },
		chat: { streamIteration: jest.fn().mockResolvedValue({ content: "title" }) },
	} as unknown as AgentLlmClient;
	const startedInDocs: AgentEvent[] = [
		{ type: "user_message", turnId: "turn-0", ts: 0, content: "hi", openCatalogName: "docs" },
		{ type: "catalog_snapshot", turnId: "turn-0", ts: 0, catalogName: "docs", content: "docs snapshot" },
	];

	async function sendFrom(session: AgentSession, openCatalogName?: string) {
		await session.submitUserMessage({ ...userInput("что в этом каталоге?", llmClient), openCatalogName }, app);
		await session.runChain;
		return session.events.findLast((event) => event.type === "user_message");
	}

	test("attaches the new catalog to a message sent from another catalog", async () => {
		const session = createSession([...startedInDocs]);

		expect(await sendFrom(session, "api")).toMatchObject({ catalogSwitchDescription: "switched to api" });
	});

	test("attaches the home page to a message sent after leaving the catalog", async () => {
		const session = createSession([...startedInDocs]);

		expect(await sendFrom(session, undefined)).toMatchObject({ catalogSwitchDescription: "switched home" });
	});

	test("attaches nothing while the user stays in the same catalog", async () => {
		const session = createSession([...startedInDocs]);

		expect(await sendFrom(session, "docs")).not.toHaveProperty("catalogSwitchDescription");
	});

	test("attaches a switch once: the next message from the same catalog carries nothing", async () => {
		const session = createSession([...startedInDocs]);
		await sendFrom(session, "api");

		expect(await sendFrom(session, "api")).not.toHaveProperty("catalogSwitchDescription");
	});

	test("attaches nothing to the first message: the snapshot covers it", async () => {
		const session = createSession();

		expect(await sendFrom(session, "api")).not.toHaveProperty("catalogSwitchDescription");
	});
});
