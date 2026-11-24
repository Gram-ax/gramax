import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { memo, useMemo, useRef } from "react";
import type { ChatMessage } from "../types/chat";
import { partitionSectionMessages } from "../utils/partitionSectionMessages";
import { getMissingSecretsFromToolResult } from "./getMissingSecretsFromToolResult";
import { MessageCard } from "./MessageCard";
import { MissingSecretWarning } from "./MessageCard/MissingSecretWarning";
import { MessageGroup } from "./MessageGroup";
import { ThinkingCollapsible } from "./ThinkingCollapsible";
import { WorkingStatus } from "./WorkingStatus";

export type Section = {
	user: ChatMessage;
	responses: ChatMessage[];
};

const maxTs = (messages: ChatMessage[]): number => {
	let max = 0;
	for (const m of messages) if (m.ts && m.ts > max) max = m.ts;
	return max;
};

const minTs = (messages: ChatMessage[]): number | undefined => {
	let min = Number.POSITIVE_INFINITY;
	for (const m of messages) if (m.ts && m.ts < min) min = m.ts;
	return Number.isFinite(min) ? min : undefined;
};

type SectionBlockProps = {
	section: Section;
	isLast: boolean;
	streamingMessageId: string | null;
	showThinking: boolean;
};

export const SectionBlock = memo(({ section, isLast, streamingMessageId, showThinking }: SectionBlockProps) => {
	const { user, responses } = section;

	const turnEverActiveRef = useRef(false);
	if (showThinking) turnEverActiveRef.current = true;

	const turnDuration = useMemo(() => responses.find((m) => m.kind === "turn_duration"), [responses]);
	const isFinished = !!turnDuration;
	const turnStartedAt = user.ts ?? minTs(responses) ?? Date.now();

	const firstCompletedExpIdx = useMemo(
		() => responses.findIndex((m) => m.kind === "assistant" && !m.isLoading),
		[responses],
	);
	const hasThinkingBlock = firstCompletedExpIdx !== -1;

	const effectiveDurationMs = useMemo(() => {
		if (!hasThinkingBlock) return undefined;
		if (turnDuration?.ts !== undefined) return turnDuration.ts - turnStartedAt;
		if (turnEverActiveRef.current) return undefined;
		const lastTs = maxTs(responses);
		return lastTs > turnStartedAt ? lastTs - turnStartedAt : undefined;
	}, [hasThinkingBlock, responses, turnDuration, turnStartedAt]);

	const statusMessages = useMemo(
		() => responses.filter((m) => m.kind === "cancelled" || m.kind === "error" || m.kind === "warning"),
		[responses],
	);
	const visibleStatusMessages = useMemo(
		() => statusMessages.filter((m) => isFinished || m.kind !== "warning"),
		[statusMessages, isFinished],
	);

	const compactedMessage = useMemo(() => responses.find((m) => m.kind === "context_compacted"), [responses]);

	const cancelledDurationMs = useMemo(() => {
		const cancelled = responses.find((m) => m.kind === "cancelled");
		if (!cancelled) return undefined;
		const endTs = cancelled.ts ?? maxTs(responses);
		const startTs = user.ts;
		if (startTs == null || !endTs || endTs <= startTs) return undefined;
		return endTs - startTs;
	}, [responses, user.ts]);

	const preThinkingMessages = useMemo(() => {
		if (hasThinkingBlock) {
			return responses.slice(0, firstCompletedExpIdx + 1).filter((m) => m.kind !== "context_compacted");
		}
		return responses.filter((m) => m.kind !== "turn_duration" && m.kind !== "context_compacted");
	}, [responses, firstCompletedExpIdx, hasThinkingBlock]);

	const afterFirst = useMemo(() => {
		if (!hasThinkingBlock) return [];
		return responses
			.slice(firstCompletedExpIdx + 1)
			.filter(
				(m) =>
					m.kind !== "turn_duration" &&
					m.kind !== "context_compacted" &&
					!statusMessages.some((s) => s === m),
			);
	}, [responses, firstCompletedExpIdx, statusMessages, hasThinkingBlock]);

	const { insideMessages, belowAssistant, belowAssistantIsGray, belowToolMessages } = useMemo(
		() => partitionSectionMessages(afterFirst, isFinished, hasThinkingBlock),
		[afterFirst, isFinished, hasThinkingBlock],
	);

	// Hide the "Worked Ns" collapsible when the turn boils down to a single assistant
	// message with no intermediate steps — there's nothing to collapse, so no point labeling it.
	const showThinkingCollapsible =
		showThinking || insideMessages.length > 0 || belowAssistant !== null || belowToolMessages.length > 0;

	const lastAssistantId = useMemo(() => {
		for (let i = responses.length - 1; i >= 0; i--) {
			const m = responses[i];
			if (m.kind === "assistant" && !m.isLoading && m.description !== "") return m.id;
		}
		return null;
	}, [responses]);

	const showCopyButton = !showThinking && streamingMessageId === null;
	const copyButtonMessageId = showCopyButton ? lastAssistantId : null;

	const missingSecretWarning = useMemo(() => {
		if (!isLast) return null;
		const secrets: string[] = [];
		for (const m of responses) {
			if (m.kind !== "tool_result") continue;
			const warning = getMissingSecretsFromToolResult(m);
			if (!warning) continue;
			for (const secret of warning.secrets) {
				if (!secrets.includes(secret)) secrets.push(secret);
			}
		}
		return secrets.length > 0 ? { secrets } : null;
	}, [isLast, responses]);
	const missingSecretWarningAnchorIsVisible =
		lastAssistantId !== null &&
		(preThinkingMessages.some((m) => m.id === lastAssistantId) || belowAssistant?.id === lastAssistantId);
	const renderMissingSecretWarningAtSectionEnd =
		showCopyButton &&
		missingSecretWarning &&
		(!missingSecretWarningAnchorIsVisible || visibleStatusMessages.length > 0);
	const missingSecretWarningMessageId =
		showCopyButton && missingSecretWarning && !renderMissingSecretWarningAtSectionEnd ? lastAssistantId : null;

	return (
		<div className={cn("group/turn w-full min-w-0 shrink-0")} data-turn-ts={user.ts}>
			<MessageCard message={user} stickyUserPrompt streamDescription={streamingMessageId === user.id} />

			{(preThinkingMessages.length > 0 || showThinking || hasThinkingBlock) && (
				<div className={cn("w-full min-w-0 space-y-2", isLast && "flex-1 pb-5")}>
					{preThinkingMessages.length > 0 && (
						<MessageGroup
							cancelledDurationMs={cancelledDurationMs}
							copyButtonMessageId={copyButtonMessageId}
							footerAlwaysVisible={isLast}
							isFinished={isFinished}
							messages={preThinkingMessages}
							missingSecretWarning={missingSecretWarning}
							missingSecretWarningMessageId={missingSecretWarningMessageId}
							streamingMessageId={hasThinkingBlock ? null : streamingMessageId}
						/>
					)}

					{!hasThinkingBlock && showThinking && streamingMessageId === null && (
						<WorkingStatus label={t("agent.thinking")} startedAt={turnStartedAt} />
					)}

					{hasThinkingBlock && (
						<>
							{showThinkingCollapsible && (
								<ThinkingCollapsible
									durationMs={effectiveDurationMs}
									hasContent={insideMessages.length > 0}
									isActive={showThinking}
									startedAt={turnStartedAt}
								>
									<MessageGroup
										isFinished={isFinished}
										messages={insideMessages}
										streamingMessageId={null}
									/>
								</ThinkingCollapsible>
							)}

							{compactedMessage && <MessageCard message={compactedMessage} />}

							{belowAssistant && (
								<div className="group" data-gray={belowAssistantIsGray || undefined}>
									<MessageCard
										copyButtonMessageId={copyButtonMessageId}
										footerAlwaysVisible={isLast}
										message={belowAssistant}
										missingSecretWarning={missingSecretWarning}
										missingSecretWarningMessageId={missingSecretWarningMessageId}
										streamDescription={streamingMessageId === belowAssistant.id}
									/>
								</div>
							)}

							{belowToolMessages.length > 0 && (
								<div className="group" data-gray="true">
									<MessageGroup
										isFinished={isFinished}
										messages={belowToolMessages}
										streamingMessageId={streamingMessageId}
									/>
								</div>
							)}

							{visibleStatusMessages.map((m) => (
								<MessageCard cancelledDurationMs={cancelledDurationMs} key={m.id} message={m} />
							))}
						</>
					)}
				</div>
			)}

			{/* No completed assistant message to anchor the warning to, so render it at the section end. */}
			{renderMissingSecretWarningAtSectionEnd && <MissingSecretWarning warning={missingSecretWarning} />}
		</div>
	);
});
