import { type AgentTimelineEntry, isPlainObject } from "@ext/agent/components/utils/agentTimeline";
import type { AgentEvent } from "@ext/agent/core/events";

const isWhitespaceOnlyContent = (content: string): boolean => {
	return content.trim().length === 0;
};

const findLastMeaningfulEntryIndex = (entries: AgentTimelineEntry[]): number => {
	for (let i = entries.length - 1; i >= 0; i--) {
		const entry = entries[i];
		if (entry.kind !== "message") return i;
		if (entry.content.trim().length > 0) return i;
	}
	return -1;
};

const findStreamingAssistantIndex = (entries: AgentTimelineEntry[]): number => {
	const lastIndex = entries.length - 1;
	const last = entries[lastIndex];
	if (last?.kind === "message" && last.role === "assistant" && last.streaming) return lastIndex;
	return -1;
};

export const hasAgentResponseEvent = (events: AgentEvent[]): boolean => {
	return events.some(
		(e) =>
			e.type === "assistant_delta" ||
			e.type === "assistant_message" ||
			e.type === "tool_call_requested" ||
			e.type === "tool_result" ||
			e.type === "turn_finished" ||
			e.type === "context_compacted" ||
			e.type === "error",
	);
};

export const dismissAgentErrors = (entries: AgentTimelineEntry[]): AgentTimelineEntry[] =>
	entries.map((entry) => (entry.kind === "error" && !entry.dismissed ? { ...entry, dismissed: true } : entry));

export const reduceTimeline = (prev: AgentTimelineEntry[], incoming: AgentEvent[]): AgentTimelineEntry[] => {
	let next = [...prev];
	for (const e of incoming) {
		switch (e.type) {
			case "user_message":
				next = dismissAgentErrors(next);
				next.push({
					kind: "message",
					role: "user",
					content: e.content,
					ts: e.ts,
					attachments: e.attachments,
					quotedText: e.quote?.text,
				});
				break;
			case "assistant_delta": {
				const streamingIdx = findStreamingAssistantIndex(next);
				const target = streamingIdx >= 0 ? next[streamingIdx] : undefined;
				const contentIsWhitespaceOnly = isWhitespaceOnlyContent(e.content);
				if (target?.kind === "message" && target.role === "assistant") {
					next[streamingIdx] = { ...target, content: target.content + e.content, ts: e.ts };
				} else {
					const lastMeaningfulEntryIndex = findLastMeaningfulEntryIndex(next);
					const lastMeaningfulEntry =
						lastMeaningfulEntryIndex >= 0 ? next[lastMeaningfulEntryIndex] : undefined;
					const isWhitespaceBetweenToolEntries =
						contentIsWhitespaceOnly &&
						(lastMeaningfulEntry?.kind === "tool_call" || lastMeaningfulEntry?.kind === "tool_result");
					if (isWhitespaceBetweenToolEntries) {
						break;
					}
					next.push({
						kind: "message",
						role: "assistant",
						content: e.content,
						ts: e.ts,
						streaming: true,
					});
				}
				break;
			}
			case "assistant_message": {
				const content = e.contentPreview ?? e.content;
				const streamingIdx = findStreamingAssistantIndex(next);
				const target = streamingIdx >= 0 ? next[streamingIdx] : undefined;
				if (target?.kind === "message" && target.role === "assistant") {
					next[streamingIdx] = { ...target, content, streaming: false, ts: e.ts };
				} else {
					next.push({
						kind: "message",
						role: "assistant",
						content,
						ts: e.ts,
					});
				}
				break;
			}
			case "tool_call_requested":
				next.push({
					kind: "tool_call",
					ts: e.ts,
					name: e.name,
					toolCallId: e.toolCallId,
					arguments: isPlainObject(e.arguments) ? e.arguments : {},
					preview: e.preview,
				});
				break;
			case "tool_result":
				next.push({
					kind: "tool_result",
					ts: e.ts,
					name: e.name,
					toolCallId: e.toolCallId,
					content: e.content,
					contentPreview: e.contentPreview,
					fullLength: e.fullLength,
					isError: e.isError,
				});
				break;
			case "error":
				next.push({
					kind: "error",
					ts: e.ts,
					message: e.message,
					errorType: e.errorType,
					retryWith: "retry",
				});
				break;
			case "turn_retried":
				next = dismissAgentErrors(next);
				break;
			case "context_compacted": {
				const existing = next.find((entry) => entry.kind === "context_compacted" && entry.turnId === e.turnId);
				if (!existing) {
					next.push({ kind: "context_compacted", ts: e.ts, turnId: e.turnId, visible: false });
				}
				break;
			}
			case "turn_finished": {
				const last = next.at(-1);
				if (last?.kind === "message" && last.role === "assistant" && last.streaming) {
					next[next.length - 1] = { ...last, streaming: false };
				}
				if (e.status === "cancelled") {
					next.push({ kind: "cancelled", ts: e.ts });
				}
				const compactedIdx = next.findIndex(
					(entry) => entry.kind === "context_compacted" && entry.turnId === e.turnId,
				);
				if (compactedIdx >= 0) {
					next[compactedIdx] = { kind: "context_compacted", ts: e.ts, turnId: e.turnId, visible: true };
				}
				const hasUserMessage = next.some((entry) => entry.kind === "message" && entry.role === "user");
				if (hasUserMessage) {
					next.push({ kind: "turn_duration", ts: e.ts });
				}
				break;
			}
			default:
				break;
		}
	}
	return next;
};
