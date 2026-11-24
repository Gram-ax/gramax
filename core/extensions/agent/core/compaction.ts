import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { AgentLlmClient } from "../llm/agentLlmClient";
import type { ChatCompletionUsage } from "../llm/agentLlmContracts";
import type { ToolDefinition } from "../mcp/tool";
import { AGENT_PROMPT_MAP } from "../prompts/agentPromptMap";
import { COMPACTION_PROMPT_MAP } from "../prompts/compactionPromptMap";
import { agentConfig } from "./agentConfig";
import type { AgentEvent } from "./events";

const SYSTEM_COMPACTION_CALL_ID_PREFIX = "compact-";
const ATTACHMENT_SAVING_TOOL_NAMES = new Set(["transcribe_audio", "recognize_image"]);

export type CompactionResult = {
	summary: string;
	tailUserMessages: Extract<AgentEvent, { type: "user_message" }>[];
};

export class ContextCompactor {
	constructor(
		private readonly _llmClient: AgentLlmClient,
		private readonly _tailUserCharsBudget: number,
	) {}

	async compact(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		events: AgentEvent[],
		tools: ToolDefinition[],
		catalogName: string | undefined,
		onUsage?: (usage: ChatCompletionUsage) => void,
	): Promise<CompactionResult> {
		const requestBody = await this._llmClient.mapper.buildRequestBody(
			app,
			ctx,
			commands,
			events,
			tools.length ? tools : undefined,
			catalogName,
			this._llmClient.adapter,
			COMPACTION_PROMPT_MAP.summaryRequest,
		);
		const result = await this._llmClient.chat.streamIteration(
			this._llmClient.adapter,
			requestBody,
			() => {},
			undefined,
			onUsage,
		);
		if (result.tool_calls?.length) throw new Error("model called a tool instead of writing the summary");
		const summary = result.content?.trim() ?? "";
		if (!summary) throw new Error("model returned an empty summary");
		return {
			summary: `${COMPACTION_PROMPT_MAP.handoffPrefix}\n\n${summary}`,
			tailUserMessages: this._selectTailUserMessages(events),
		};
	}

	static newSystemCallId(): string {
		return `${SYSTEM_COMPACTION_CALL_ID_PREFIX}${globalThis.crypto.randomUUID()}`;
	}

	static isSystemCall(event: Extract<AgentEvent, { type: "tool_call_requested" }>): boolean {
		return event.name === "compact_context" && event.toolCallId.startsWith(SYSTEM_COMPACTION_CALL_ID_PREFIX);
	}

	static toModelArguments(
		event: Extract<AgentEvent, { type: "tool_call_requested" }>,
		finishedTurnIds: Set<string>,
	): string {
		const { toolPayloadMaxTokens, charsPerTokenEstimate } = agentConfig;
		const args = event.arguments ?? {};
		const serialized = ContextCompactor._serializedArguments(event);
		if (!finishedTurnIds.has(event.turnId)) return serialized;
		const limit = toolPayloadMaxTokens * charsPerTokenEstimate;
		if (serialized.length <= limit) return serialized;
		if (typeof args !== "object" || Array.isArray(args)) {
			return JSON.stringify({ cleared: AGENT_PROMPT_MAP.toolCallCleared });
		}
		return JSON.stringify(ContextCompactor._clearLargestValues(args as Record<string, unknown>, limit));
	}

	static toModelContent(event: Extract<AgentEvent, { type: "tool_result" }>, finishedTurnIds: Set<string>): string {
		const { toolPayloadMaxTokens, charsPerTokenEstimate } = agentConfig;
		const content = ContextCompactor._rawContent(event);
		if (!finishedTurnIds.has(event.turnId)) return content;
		if (content.length <= toolPayloadMaxTokens * charsPerTokenEstimate) return content;
		const savedAttachments = ATTACHMENT_SAVING_TOOL_NAMES.has(event.name)
			? ContextCompactor._savedAttachments(content)
			: undefined;
		if (!savedAttachments) return AGENT_PROMPT_MAP.toolResultCleared;
		return JSON.stringify({ ...savedAttachments, cleared: AGENT_PROMPT_MAP.toolResultClearedToAttachment });
	}

	static finishedTurnIds(events: AgentEvent[]): Set<string> {
		const finishedIds = new Set(
			events.filter((event) => event.type === "turn_finished").map((event) => event.turnId),
		);
		const finishedGroups = ContextCompactor._retryGroups(events).filter((group) =>
			finishedIds.has(group.at(-1) ?? ""),
		);
		return new Set(finishedGroups.flat());
	}

	static clearedContextTokens(events: AgentEvent[], turnId: string): number {
		const finishedTurnIds = new Set(
			ContextCompactor._retryGroups(events).find((group) => group.includes(turnId)) ?? [turnId],
		);
		const lastCompactionIndex = events.findLastIndex((event) => event.type === "context_compacted");
		let clearedChars = 0;
		for (const event of events.slice(lastCompactionIndex + 1)) {
			if (!finishedTurnIds.has(event.turnId)) continue;
			if (event.type === "tool_call_requested") {
				clearedChars +=
					ContextCompactor._serializedArguments(event).length -
					ContextCompactor.toModelArguments(event, finishedTurnIds).length;
			}
			if (event.type === "tool_result") {
				clearedChars +=
					ContextCompactor._rawContent(event).length -
					ContextCompactor.toModelContent(event, finishedTurnIds).length;
			}
		}
		return Math.round(clearedChars / agentConfig.charsPerTokenEstimate);
	}

	private static _retryGroups(events: AgentEvent[]): string[][] {
		const groups: string[][] = [];
		for (const event of events) {
			const current = groups.at(-1);
			if (current?.includes(event.turnId)) continue;
			if (event.type === "turn_retried" && current) current.push(event.turnId);
			else groups.push([event.turnId]);
		}
		return groups;
	}

	private _selectTailUserMessages(events: AgentEvent[]): Extract<AgentEvent, { type: "user_message" }>[] {
		const userMessages = events.filter(
			(e): e is Extract<AgentEvent, { type: "user_message" }> => e.type === "user_message",
		);
		const tail: Extract<AgentEvent, { type: "user_message" }>[] = [];
		let total = 0;
		for (let i = userMessages.length - 1; i >= 0; i--) {
			const len = userMessages[i].content.length;
			if (total + len > this._tailUserCharsBudget && tail.length > 0) break;
			tail.unshift(userMessages[i]);
			total += len;
		}
		return tail;
	}

	private static _serializedArguments(event: Extract<AgentEvent, { type: "tool_call_requested" }>): string {
		return JSON.stringify(event.arguments ?? {});
	}

	private static _savedAttachments(
		content: string,
	): { attachmentItemPath: string; renderedPages?: unknown } | undefined {
		try {
			const { attachmentItemPath, renderedPages } = JSON.parse(content) as {
				attachmentItemPath?: unknown;
				renderedPages?: unknown;
			};
			if (typeof attachmentItemPath !== "string") return undefined;
			return renderedPages === undefined ? { attachmentItemPath } : { attachmentItemPath, renderedPages };
		} catch {
			return undefined;
		}
	}

	private static _rawContent(event: Extract<AgentEvent, { type: "tool_result" }>): string {
		return event.content ?? event.contentPreview;
	}

	private static _clearLargestValues(args: Record<string, unknown>, limit: number): Record<string, unknown> {
		const cleared = { ...args };
		const keysBySize = Object.keys(cleared).sort(
			(a, b) => JSON.stringify(cleared[b]).length - JSON.stringify(cleared[a]).length,
		);
		for (const key of keysBySize) {
			if (JSON.stringify(cleared).length <= limit) break;
			cleared[key] = AGENT_PROMPT_MAP.toolCallCleared;
		}
		return cleared;
	}
}
