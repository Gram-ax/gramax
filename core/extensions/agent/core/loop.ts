import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { AgentLlmClient, ChatCompletionToolCall, ChatCompletionUsage } from "../llm";
import { agentLlmConfig } from "../llm";
import { LinkAdapter } from "../mcp/parser/adapters/linkAdapter";
import type { ToolDefinition } from "../mcp/tool";
import { buildToolPreview } from "../mcp/toolPreview";
import { buildCatalogSnapshot, buildCatalogsListSnapshot } from "../prompts";
import { agentConfig } from "./agentConfig";
import { AgentErrorType } from "./agentError";
import { ContextCompactor } from "./compaction";
import { type AgentEvent, findCatalogSnapshot, findLastCatalogSnapshot, isBrowserAllowedForTurn } from "./events";

export type AgentLoopCallbacks = {
	onEvent: (e: AgentEvent) => void;
};

export async function runAgentTurn(options: {
	turnId: string;
	sessionId: string;
	app: Application;
	ctx: Context;
	commands: CommandTree;
	llmClient: AgentLlmClient;
	events: AgentEvent[];
	takePushedMessages: () => Promise<AgentEvent[]>;
	callbacks: AgentLoopCallbacks;
	onLlmUsage?: (usage: ChatCompletionUsage) => void;
	signal?: AbortSignal;
}): Promise<void> {
	const {
		turnId,
		sessionId,
		app,
		ctx,
		commands,
		llmClient,
		events,
		takePushedMessages,
		callbacks,
		onLlmUsage,
		signal,
	} = options;
	const maxSteps = agentConfig.maxSteps;
	const previewMax = agentConfig.toolPreviewMaxChars;
	const push = (e: AgentEvent) => callbacks.onEvent(e);
	const toolRegistry = app.agentManager.toolRegistry;
	const session = app.agentManager.sessions.get(sessionId);
	let catalogName = session?.openCatalogName ?? undefined;

	signal?.throwIfAborted();
	const getToolDefs = () =>
		toolRegistry.getTools({
			endpoint: llmClient.adapter.endpoint,
			browserAllowed: isBrowserAllowedForTurn(events),
		});
	let toolDefs = getToolDefs();
	if (!findCatalogSnapshot(events)) {
		await pushCatalogSnapshot(app, ctx, catalogName, turnId, push);
	}

	const compactionTriggerTokens = (agentLlmConfig.contextWindowTokens * agentConfig.compactionTriggerPercent) / 100;
	let compactionFailed = false;

	for (let step = 0; maxSteps === null || step < maxSteps; step++) {
		const overThreshold = !!session && session.usage.contextTokensUsed >= compactionTriggerTokens;
		if (overThreshold && !compactionFailed) {
			const compacted = await executeOneToolCall({
				tools: toolDefs,
				tc: {
					id: ContextCompactor.newSystemCallId(),
					type: "function",
					function: { name: "compact_context", arguments: "{}" },
				},
				turnId,
				app,
				ctx,
				commands,
				sessionId,
				llmClient,
				push,
				previewMax,
				onLlmUsage,
				origin: "system",
				signal,
			});
			compactionFailed = !compacted;
		}

		const requestBody = await llmClient.mapper.buildRequestBody(
			app,
			ctx,
			commands,
			events,
			toolDefs.length ? toolDefs : undefined,
			catalogName,
			llmClient.adapter,
		);
		const streamed = await llmClient.chat.streamIteration(
			llmClient.adapter,
			requestBody,
			(piece) => push({ type: "assistant_delta", turnId, ts: Date.now(), content: piece }),
			signal,
			onLlmUsage,
		);

		const toolCalls = streamed.tool_calls;
		const textOut = streamed.content ?? "";

		if (textOut || streamed.reasoning_content) {
			const contentPreview = await LinkAdapter.toChat(textOut, app.wm, session?.fileHandles).catch(() => textOut);
			push({
				type: "assistant_message",
				turnId,
				ts: Date.now(),
				content: textOut,
				contentPreview,
				reasoningContent: streamed.reasoning_content ?? undefined,
			});
		}

		if (toolCalls?.length) {
			for (const tc of toolCalls) {
				await executeOneToolCall({
					tools: toolDefs,
					tc,
					turnId,
					app,
					ctx,
					commands,
					sessionId,
					llmClient,
					push,
					previewMax,
					onLlmUsage,
					signal,
				});
			}
		}

		const pushedMessages = await takePushedMessages();
		for (const message of pushedMessages) push(message);
		if (pushedMessages.length) {
			toolDefs = getToolDefs();
			catalogName = session?.openCatalogName ?? undefined;
		}

		if (toolCalls?.length || pushedMessages.length) continue;
		return;
	}

	push({
		type: "error",
		turnId,
		ts: Date.now(),
		message: `Agent step limit exceeded (${maxSteps})`,
		errorType: AgentErrorType.MaxStepsExceeded,
	});
}

async function executeOneToolCall(options: {
	tools: ToolDefinition[];
	tc: ChatCompletionToolCall;
	turnId: string;
	app: Application;
	ctx: Context;
	commands: CommandTree;
	sessionId: string;
	llmClient: AgentLlmClient;
	push: (e: AgentEvent) => void;
	previewMax: number;
	onLlmUsage?: (usage: ChatCompletionUsage) => void;
	origin?: "system";
	signal?: AbortSignal;
}): Promise<boolean> {
	const {
		tools,
		tc,
		turnId,
		app,
		ctx,
		commands,
		sessionId,
		llmClient,
		push,
		previewMax,
		onLlmUsage,
		origin,
		signal,
	} = options;
	const toolRegistry = app.agentManager.toolRegistry;
	const fileHandles = app.agentManager.sessions.fileHandles(sessionId);
	const name = tc.function.name;
	const argumentsText = tc.function.arguments ?? "{}";
	let args: unknown;
	try {
		args = argumentsText ? JSON.parse(argumentsText) : {};
	} catch {
		args = { raw: argumentsText };
	}
	const preview = await buildToolPreview(args, app, ctx);

	push({
		type: "tool_call_requested",
		turnId,
		ts: Date.now(),
		toolCallId: tc.id,
		name,
		arguments: args,
		preview,
		origin,
	});

	const decision = await toolRegistry.policy.beforeToolCall({
		sessionId,
		toolName: name,
		args,
	});

	if (decision.decision === "pending_approval") {
		push({
			type: "tool_awaiting_confirmation",
			turnId,
			ts: Date.now(),
			correlationId: decision.correlationId,
			toolCallId: tc.id,
			name,
			summary: decision.summary,
		});
		push({
			type: "error",
			turnId,
			ts: Date.now(),
			message: "Tool confirmation is not implemented",
			errorType: AgentErrorType.Unexpected,
		});
		return false;
	}

	let toolResult: Awaited<ReturnType<typeof toolRegistry.executeTool>>;
	try {
		toolResult = await toolRegistry.executeTool(
			tools,
			name,
			args,
			app,
			ctx,
			commands,
			sessionId,
			llmClient,
			onLlmUsage,
			signal,
		);
	} catch (e) {
		if (e instanceof DOMException && e.name === "AbortError") {
			const text = "cancelled by user; tool may have completed";
			push({
				type: "tool_result",
				turnId,
				ts: Date.now(),
				toolCallId: tc.id,
				name,
				content: text,
				contentPreview: text,
				fullLength: text.length,
				isError: true,
				files: fileHandles?.takeIssued(text),
			});
		}
		throw e;
	}
	let text: string;
	if (toolResult.ok) {
		text = JSON.stringify(toolResult.data ?? null, null, 2);
	} else if (toolResult.data !== undefined) {
		text = JSON.stringify({ error: toolResult.error, data: toolResult.data }, null, 2);
	} else {
		text = toolResult.error ?? "";
	}
	const contentPreview =
		text.length <= previewMax ? text : `${text.slice(0, previewMax)}… [truncated, ${text.length} characters total]`;
	const shouldRefreshPage = toolResult.ok && toolResult.refreshPage === true;
	const catalogMutated = toolResult.ok && toolResult.navChanged === true;

	push({
		type: "tool_result",
		turnId,
		ts: Date.now(),
		toolCallId: tc.id,
		name,
		content: text,
		contentPreview,
		fullLength: text.length,
		isError: !toolResult.ok,
		refreshPage: shouldRefreshPage,
		catalogMutated,
		files: fileHandles?.takeIssued(text),
	});

	if (name === "compact_context" && toolResult.ok) {
		const data = toolResult.data as {
			summary: string;
			tailUserMessages: Extract<AgentEvent, { type: "user_message" }>[];
		};
		push({
			type: "context_compacted",
			turnId,
			ts: Date.now(),
			summary: data.summary,
			tailUserMessages: data.tailUserMessages,
		});
		const session = app.agentManager.sessions.get(sessionId);
		const lastSnapshot = session && findLastCatalogSnapshot(session.events);
		const catalogName = lastSnapshot?.catalogName ?? session?.openCatalogName;
		await pushCatalogSnapshot(app, ctx, catalogName ?? undefined, turnId, push);
	}
	return toolResult.ok;
}

async function pushCatalogSnapshot(
	app: Application,
	ctx: Context,
	catalogName: string | undefined,
	turnId: string,
	push: (e: AgentEvent) => void,
): Promise<void> {
	const content = catalogName
		? await buildCatalogSnapshot(app, ctx, catalogName)
		: buildCatalogsListSnapshot(app, ctx);
	if (content) push({ type: "catalog_snapshot", turnId, ts: Date.now(), catalogName, content });
}
