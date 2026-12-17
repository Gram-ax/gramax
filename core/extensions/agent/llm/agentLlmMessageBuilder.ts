import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { ContextCompactor } from "../core/compaction";
import { type AgentEvent, findCatalogSnapshot, isBrowserAllowedForTurn } from "../core/events";
import { getAgentSkills, getSystemPrompt, getUserMessage } from "../prompts";

export type LlmToolCallSpec = { id: string; name: string; argumentsJson: string };

export interface AgentLlmMessageBuilder<TResult> {
	pushSystem(content: string): void;
	pushUser(content: string): void;
	pushAssistant(content: string | null, reasoningContent: string | undefined, toolCalls: LlmToolCallSpec[]): void;
	pushToolResult(toolCallId: string, content: string): void;
	reset(): void;
	build(): TResult;
}

export async function walkAgentEvents<TResult>(
	app: Application,
	ctx: Context,
	commands: CommandTree,
	allEvents: AgentEvent[],
	catalogName: string | undefined,
	builder: AgentLlmMessageBuilder<TResult>,
	trailingUserText?: string,
): Promise<TResult> {
	const events = withoutSystemToolCalls(allEvents);
	const catalogSnapshot = findCatalogSnapshot(events);
	const chatCatalogName = catalogSnapshot?.catalogName ?? catalogName;
	const skills = await getAgentSkills(app, ctx, commands, chatCatalogName);
	const skillsByCatalog = new Map([[chatCatalogName, skills]]);
	const getMessageSkills = async (catalogName: string | undefined) => {
		if (!skillsByCatalog.has(catalogName)) {
			skillsByCatalog.set(catalogName, await getAgentSkills(app, ctx, commands, catalogName));
		}
		return skillsByCatalog.get(catalogName);
	};
	builder.pushSystem(
		await getSystemPrompt(
			app,
			ctx,
			chatCatalogName,
			skills,
			isBrowserAllowedForTurn(events),
			catalogSnapshot?.content,
		),
	);

	const finishedTurnIds = ContextCompactor.finishedTurnIds(events);
	let toolStepText: string | null = null;
	let toolStepReasoning: string | undefined;
	let toolStepCallIds: string[] = [];

	const flushToolStep = () => {
		const pairs: {
			request: Extract<AgentEvent, { type: "tool_call_requested" }>;
			result: Extract<AgentEvent, { type: "tool_result" }>;
		}[] = [];
		for (const toolCallId of toolStepCallIds) {
			const request = events.find(
				(e): e is Extract<AgentEvent, { type: "tool_call_requested" }> =>
					e.type === "tool_call_requested" && e.toolCallId === toolCallId,
			);
			const result = events.find(
				(e): e is Extract<AgentEvent, { type: "tool_result" }> =>
					e.type === "tool_result" && e.toolCallId === toolCallId,
			);
			if (!request || !result) continue;
			pairs.push({ request, result });
		}
		if (!pairs.length) {
			toolStepText = null;
			toolStepReasoning = undefined;
			toolStepCallIds = [];
			return;
		}
		const toolCalls: LlmToolCallSpec[] = pairs.map(({ request }) => ({
			id: request.toolCallId,
			name: request.name,
			argumentsJson: ContextCompactor.toModelArguments(request, finishedTurnIds),
		}));
		builder.pushAssistant(toolStepText, toolStepReasoning, toolCalls);
		for (const { result } of pairs) {
			builder.pushToolResult(result.toolCallId, ContextCompactor.toModelContent(result, finishedTurnIds));
		}
		toolStepText = null;
		toolStepReasoning = undefined;
		toolStepCallIds = [];
	};

	const stepRequestedCompaction = () =>
		toolStepCallIds.some((toolCallId) =>
			events.some(
				(e) => e.type === "tool_call_requested" && e.toolCallId === toolCallId && e.name === "compact_context",
			),
		);

	let previousUserTs: number | undefined;
	for (let i = 0; i < events.length; i++) {
		const event = events[i];
		switch (event.type) {
			case "user_message":
				flushToolStep();
				builder.pushUser(
					await getUserMessage(
						app,
						ctx,
						event,
						await getMessageSkills(event.openCatalogName),
						previousUserTs,
					),
				);
				previousUserTs = event.ts;
				break;
			case "context_compacted": {
				const resumedStep = stepRequestedCompaction()
					? { text: toolStepText, reasoning: toolStepReasoning }
					: { text: null, reasoning: undefined };
				flushToolStep();
				builder.reset();
				previousUserTs = undefined;
				for (const tailEvent of event.tailUserMessages) {
					builder.pushUser(
						await getUserMessage(
							app,
							ctx,
							tailEvent,
							await getMessageSkills(tailEvent.openCatalogName),
							previousUserTs,
						),
					);
					previousUserTs = tailEvent.ts;
				}
				builder.pushUser(event.summary);
				toolStepText = resumedStep.text;
				toolStepReasoning = resumedStep.reasoning;
				break;
			}
			case "turn_finished":
				flushToolStep();
				break;
			case "assistant_message": {
				let followedByToolCalls = false;
				for (let j = i + 1; j < events.length; j++) {
					const next = events[j];
					if (next.turnId !== event.turnId) break;
					if (
						next.type === "user_message" ||
						next.type === "turn_finished" ||
						next.type === "assistant_message"
					) {
						break;
					}
					if (
						next.type === "tool_call_requested" &&
						events.some((e) => e.type === "tool_result" && e.toolCallId === next.toolCallId)
					) {
						followedByToolCalls = true;
						break;
					}
				}
				if (followedByToolCalls) {
					flushToolStep();
					toolStepText = event.content || null;
					toolStepReasoning = event.reasoningContent;
					toolStepCallIds = [];
					break;
				}
				flushToolStep();
				builder.pushAssistant(event.content, event.reasoningContent, []);
				break;
			}
			case "tool_call_requested": {
				const hasResult = events.some((e) => e.type === "tool_result" && e.toolCallId === event.toolCallId);
				if (!hasResult) break;
				toolStepCallIds.push(event.toolCallId);
				break;
			}
			case "tool_result": {
				const hasCall = events.some(
					(e) => e.type === "tool_call_requested" && e.toolCallId === event.toolCallId,
				);
				if (!hasCall || toolStepCallIds.includes(event.toolCallId)) break;
				builder.pushToolResult(event.toolCallId, ContextCompactor.toModelContent(event, finishedTurnIds));
				break;
			}
			default:
				break;
		}
	}

	flushToolStep();
	if (trailingUserText) builder.pushUser(trailingUserText);

	return builder.build();
}

function withoutSystemToolCalls(events: AgentEvent[]): AgentEvent[] {
	const systemToolCallIds = new Set<string>();
	for (const event of events) {
		if (event.type === "tool_call_requested" && event.origin === "system") systemToolCallIds.add(event.toolCallId);
	}
	return events.filter(
		(event) =>
			!(event.type === "tool_call_requested" || event.type === "tool_result") ||
			!systemToolCallIds.has(event.toolCallId),
	);
}
