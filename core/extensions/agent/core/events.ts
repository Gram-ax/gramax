import type { FileHandle } from "../mcp/parser/agentFileHandler";
import type { ToolPreview } from "../mcp/toolPreview";
import type { AgentErrorType, AgentWarningType } from "./agentError";
import type { ChatAttachment } from "./attachmentStore";

export type AgentTurnStatus = "completed" | "failed" | "cancelled";

export type AgentQuote = { catalogName?: string; itemPath?: string; text: string };

export type AgentEvent =
	| {
			type: "user_message";
			turnId: string;
			ts: number;
			content: string;
			browserAllowed?: boolean;
			attachments?: ChatAttachment[];
			quote?: AgentQuote;
			useSkill?: string;
			/** The file name of a workspace skill's article; absent for a skill of the open catalog. */
			useSkillWorkspaceId?: string;
			openCatalogName?: string;
			openItemPath?: string;
			contextDescription?: string;
			catalogSwitchDescription?: string;
	  }
	| {
			type: "context_compacted";
			turnId: string;
			ts: number;
			summary: string;
			tailUserMessages: Extract<AgentEvent, { type: "user_message" }>[];
	  }
	| { type: "assistant_delta"; turnId: string; ts: number; content: string }
	| {
			type: "assistant_message";
			turnId: string;
			ts: number;
			content: string;
			contentPreview: string;
			reasoningContent?: string;
	  }
	| {
			type: "tool_call_requested";
			turnId: string;
			ts: number;
			toolCallId: string;
			name: string;
			arguments: unknown;
			preview?: ToolPreview;
			origin?: "system";
	  }
	| {
			type: "tool_result";
			turnId: string;
			ts: number;
			toolCallId: string;
			name: string;
			content?: string;
			contentPreview: string;
			fullLength: number;
			isError: boolean;
			refreshPage?: boolean;
			catalogMutated?: boolean;
			files?: FileHandle[];
	  }
	| {
			type: "tool_awaiting_confirmation";
			turnId: string;
			ts: number;
			correlationId: string;
			toolCallId: string;
			name: string;
			summary: string;
	  }
	| {
			type: "turn_finished";
			turnId: string;
			ts: number;
			status: AgentTurnStatus;
			refreshPage?: boolean;
	  }
	| { type: "turn_retried"; turnId: string; ts: number }
	| { type: "catalog_snapshot"; turnId: string; ts: number; catalogName?: string; content: string }
	| { type: "warning"; turnId: string; ts: number; message: string; warningType: AgentWarningType }
	| { type: "error"; turnId: string; ts: number; message: string; errorType: AgentErrorType };

export const isBrowserAllowedForTurn = (events: AgentEvent[]): boolean =>
	events.findLast((event): event is Extract<AgentEvent, { type: "user_message" }> => event.type === "user_message")
		?.browserAllowed ?? false;

export const findLastCatalogSnapshot = (events: AgentEvent[]) =>
	events.findLast(
		(event): event is Extract<AgentEvent, { type: "catalog_snapshot" }> => event.type === "catalog_snapshot",
	);

export const findLastSeenCatalog = (events: AgentEvent[]): { catalogName?: string } | undefined => {
	for (let i = events.length - 1; i >= 0; i--) {
		const event = events[i];
		if (event.type === "catalog_snapshot") return { catalogName: event.catalogName };
		if (event.type === "user_message" && event.catalogSwitchDescription) {
			return { catalogName: event.openCatalogName };
		}
	}
	return undefined;
};

export const findCatalogSnapshot = (events: AgentEvent[]) => {
	const lastCompactionIndex = events.findLastIndex((event) => event.type === "context_compacted");
	return findLastCatalogSnapshot(events.slice(lastCompactionIndex + 1));
};
