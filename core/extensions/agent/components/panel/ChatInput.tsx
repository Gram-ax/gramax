import { usePlatform } from "@core-ui/hooks/usePlatform";
import { cn } from "@core-ui/utils/cn";
import type { AttachFiles } from "@ext/agent/components/hooks/useAttachFiles";
import { useAutoFocusTextarea } from "@ext/agent/components/hooks/useAutoFocusTextarea";
import type { Dictation } from "@ext/agent/components/hooks/useDictation";
import { usePendingVoiceRemovals } from "@ext/agent/components/hooks/usePendingVoiceRemovals";
import { useTranscribeVoice } from "@ext/agent/components/hooks/useTranscribeVoice";
import { QueuedMessages } from "@ext/agent/components/message/QueuedMessages";
import { ChatInputAttachments } from "@ext/agent/components/panel/ChatInputAttachments";
import { ChatModelMenu } from "@ext/agent/components/panel/ChatModelMenu";
import { ChatToolsMenu } from "@ext/agent/components/panel/ChatToolsMenu";
import {
	DictationCancelButton,
	DictationControls,
	RecordingTimer,
} from "@ext/agent/components/panel/DictationControls";
import { DictationWaveform } from "@ext/agent/components/panel/DictationWaveform";
import { SessionContextUsage } from "@ext/agent/components/panel/SessionContextUsage";
import { useActiveSessionQueue } from "@ext/agent/components/store/AgentStore";
import useChatStore, { setQuote, useChatDraft, useChatQuote } from "@ext/agent/components/store/ChatStore";
import type { SelectedSkill } from "@ext/agent/components/types/chat";
import { getAgentFileErrorText } from "@ext/agent/components/utils/agentErrorMessages";
import { insertDictatedText } from "@ext/agent/components/utils/insertDictatedText";
import { agentConfig } from "@ext/agent/core/agentConfig";

import { getAgentMode } from "@ext/agent/core/agentMode";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import type { AiAgentModel } from "@ext/agent/llm";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon } from "@ui-kit/Alert";
import { Button, IconButton } from "@ui-kit/Button";
import { Quote } from "@ui-kit/Quote";
import { Tag } from "@ui-kit/Tag";
import { AutogrowTextarea } from "@ui-kit/Textarea";
import {
	OverflowTooltip,
	Tooltip,
	TooltipContent,
	TooltipShortcut,
	TooltipText,
	TooltipTitle,
	TooltipTrigger,
} from "@ui-kit/Tooltip";
import { type ChangeEvent, type KeyboardEvent, useCallback } from "react";

type Props = {
	attach: AttachFiles;
	attachments: StoredAttachment[];
	onSubmit: (steer?: boolean) => void;
	onCancel?: () => void;
	disabled?: boolean;
	sending?: boolean;
	catalogName?: string | null;
	selectedSkill: SelectedSkill | null;
	browserAllowed: boolean;
	onSkillChange: (skill: SelectedSkill | null) => void;
	onBrowserAllowedChange: (allowed: boolean) => void;
	onSkillTagClick?: () => void;
	models: AiAgentModel[];
	modelPickAvailable: boolean;
	isModelsLoading?: boolean;
	onModelChange: (model: AiAgentModel) => void;
	dictation: Dictation;
};

const ComposerButton = ({
	icon,
	label,
	onClick,
	disabled,
	shortcut,
	steerShortcut,
}: {
	icon: string;
	label: string;
	onClick?: () => void;
	disabled?: boolean;
	shortcut?: string;
	steerShortcut?: boolean;
}) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<IconButton
				aria-label={label}
				className="size-7 rounded-lg p-0"
				disabled={disabled}
				icon={icon}
				iconClassName="size-4"
				onClick={onClick}
				size="xs"
			/>
		</TooltipTrigger>
		<TooltipContent>
			{label}
			{shortcut && <TooltipShortcut value={shortcut} />}
			{steerShortcut && (
				<TooltipText>
					{t("agent.queue.send-now")} <TooltipShortcut value="Mod-Enter" />
				</TooltipText>
			)}
		</TooltipContent>
	</Tooltip>
);

type ChatInputAlertProps = { status: "error" | "warning"; message: string; onClose: () => void };

const ChatInputAlert = ({ status, message, onClose }: ChatInputAlertProps) => (
	<Alert className="mb-2" focus="low" status={status}>
		<AlertIcon icon={status === "error" ? "alert-circle" : "triangle-alert"} />
		<AlertDescription>{message}</AlertDescription>
		<Tooltip>
			<TooltipTrigger asChild>
				<IconButton
					className="col-start-3 p-0.5 h-5"
					icon="x"
					iconClassName="size-3.5"
					onClick={onClose}
					size="xs"
					status={status === "error" ? "error" : "default"}
					variant="ghost"
				/>
			</TooltipTrigger>
			<TooltipContent>{t("agent.tooltips.close")}</TooltipContent>
		</Tooltip>
	</Alert>
);

const UnsavedRecordingAlert = ({ onRetry, onDiscard }: { onRetry: () => void; onDiscard: () => void }) => (
	<Alert className="mb-2" focus="low" status="error">
		<AlertIcon icon="alert-circle" />
		<AlertDescription>
			{t("agent.dictation.save-failed")}
			<span className="mt-1 flex gap-2">
				<Button className="h-5 p-0" onClick={onRetry} size="xs" variant="link">
					{t("agent.dictation.retry-save")}
				</Button>
				<Button className="h-5 p-0" onClick={onDiscard} size="xs" variant="link">
					{t("agent.dictation.discard-recording")}
				</Button>
			</span>
		</AlertDescription>
	</Alert>
);

const ChatInput = ({
	attach,
	attachments,
	onSubmit,
	onCancel,
	disabled,
	sending,
	catalogName = null,
	selectedSkill,
	browserAllowed,
	onSkillChange,
	onBrowserAllowedChange,
	onSkillTagClick,
	models,
	modelPickAvailable,
	isModelsLoading,
	onModelChange,
	dictation,
}: Props) => {
	const { draft: value, onDraftChange: onChange } = useChatDraft();
	const queue = useActiveSessionQueue();
	const hasQueue = !!queue?.length;
	const quote = useChatQuote();
	const quotedText = quote?.text;
	const { isTauri, isDocportal } = usePlatform();
	const agentMode = getAgentMode();
	const activeSessionId = useChatStore((s) => s.activeSessionId);
	const containerRef = useAutoFocusTextarea(disabled);
	const { attachFiles, detachFile, isAttaching, fileError, setFileError } = attach;
	const removals = usePendingVoiceRemovals(attach);
	const dictationBusy = dictation.state !== "idle" || dictation.transcribingPaths.length > 0;

	const onFileChange = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			const files = Array.from(e.target.files ?? []);
			e.target.value = "";
			void attachFiles(files);
		},
		[attachFiles],
	);

	const submit = useCallback(
		(steer = false) => {
			if (disabled || dictationBusy || isAttaching()) return;
			if (!value.trim() && attachments.length === 0) return;
			removals.commitAll();
			onSubmit(steer);
			setFileError(null);
		},
		[attachments.length, disabled, dictationBusy, isAttaching, onSubmit, removals.commitAll, setFileError, value],
	);

	const onKeyDown = useCallback(
		(e: KeyboardEvent<HTMLTextAreaElement>) => {
			if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;

			e.preventDefault();
			if (!e.repeat) submit(e.ctrlKey || e.metaKey);
		},
		[submit],
	);

	const insertDictation = useCallback(
		(text: string) => {
			const textarea = containerRef.current?.querySelector("textarea");
			const { draft, onDraftChange } = useChatStore.getState();
			const next = insertDictatedText(
				draft,
				text,
				textarea?.selectionStart ?? draft.length,
				textarea?.selectionEnd ?? draft.length,
			);
			onDraftChange(next.value);
			requestAnimationFrame(() => {
				textarea?.focus();
				textarea?.setSelectionRange(next.cursor, next.cursor);
			});
		},
		[containerRef],
	);

	const transcribeVoice = useTranscribeVoice({
		transcribe: dictation.transcribe,
		removeVoice: removals.remove,
		insertText: insertDictation,
	});

	const isRecording = dictation.state === "recording";
	const hasContent = value.trim().length > 0 || attachments.length > 0;

	return (
		<div className="w-full min-w-0">
			{fileError && (
				<ChatInputAlert
					message={getAgentFileErrorText(fileError, agentConfig.maxAttachments)}
					onClose={() => setFileError(null)}
					status="error"
				/>
			)}
			{dictation.error && (
				<ChatInputAlert message={dictation.error} onClose={dictation.clearError} status="error" />
			)}
			{dictation.limitReached && (
				<ChatInputAlert
					message={t("agent.dictation.limit-reached")}
					onClose={dictation.dismissLimitReached}
					status="warning"
				/>
			)}
			{dictation.unsavedRecording && (
				<UnsavedRecordingAlert
					onDiscard={dictation.discardUnsaved}
					onRetry={() => void dictation.retrySave()}
				/>
			)}
			{hasQueue && (
				<QueuedMessages onEdit={() => containerRef.current?.querySelector("textarea")?.focus()} queue={queue} />
			)}
			{quotedText && (
				<div className="flex items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-t-xl border-primary-border border-[0.5px] border-b-secondary-border bg-background">
					<Quote
						className="flex-1"
						onRemove={() => setQuote(null)}
						removeLabel={t("agent.tooltips.remove-quote")}
					>
						{quotedText}
					</Quote>
				</div>
			)}
			<div
				className={cn(
					"relative w-full flex flex-col gap-1 p-2 bg-background shadow-soft-sm after:absolute after:inset-0 after:pointer-events-none after:rounded-[inherit] after:border-[0.5px] after:border-primary-border after:content-['']",
					quotedText && "after:border-t-0",
					quotedText ? "rounded-b-xl" : "rounded-xl",
				)}
			>
				{(attachments.length > 0 || removals.pending.length > 0) && (
					<ChatInputAttachments
						attachments={attachments}
						onRemove={detachFile}
						removals={{
							pending: removals.pending,
							onRemove: removals.remove,
							onUndo: removals.undo,
							onExpire: removals.commit,
						}}
						transcription={
							dictation.transcriptionAvailable
								? {
										transcribingPaths: dictation.transcribingPaths,
										onTranscribe: transcribeVoice,
										onKeepTextOnly: removals.remove,
									}
								: undefined
						}
					/>
				)}

				<div className="flex items-stretch flex-col py-1 px-2" ref={containerRef}>
					<AutogrowTextarea
						autoFocus
						className="min-h-0 p-0 lg:p-0 text-sm w-full resize-none text-foreground placeholder:text-muted-foreground disabled:opacity-100 disabled:cursor-default"
						disabled={disabled}
						key={activeSessionId ?? ""}
						maxRows={12}
						minRows={1}
						onChange={(e) => onChange(e.target.value)}
						onKeyDown={onKeyDown}
						placeholder={t("agent.input.placeholder")}
						value={value}
						variant="plain"
					/>
				</div>

				<div className="flex justify-between items-center gap-1">
					{isRecording && (
						<div className="flex min-w-0 flex-1 items-center gap-1">
							<DictationCancelButton onCancel={dictation.cancel} />
							<DictationWaveform levels={dictation.levels} />
							<RecordingTimer bytes={dictation.recordedBytes} maxBytes={dictation.maxRecordingBytes} />
						</div>
					)}
					<div className={cn("flex min-w-0 h-7", isRecording && "hidden")}>
						{agentMode === "full" && (
							<div className="shrink-0">
								<ChatToolsMenu
									catalogName={catalogName}
									onFileChange={onFileChange}
									onSkillChange={onSkillChange}
									selectedSkill={selectedSkill}
								/>
							</div>
						)}

						{!isDocportal && (
							<div className="shrink-0 h-7">
								<Tooltip>
									<TooltipTrigger asChild>
										<span
											className={cn("inline-flex", !isTauri && "cursor-not-allowed")}
											tabIndex={!isTauri ? 0 : undefined}
										>
											<IconButton
												aria-label={t("agent.browser.allow")}
												aria-pressed={browserAllowed}
												className="size-7 rounded-lg p-0"
												disabled={!isTauri}
												icon="globe"
												iconClassName="size-4"
												onClick={() => onBrowserAllowedChange(!browserAllowed)}
												size="xs"
												status={browserAllowed ? "info" : "default"}
												variant="ghost"
											/>
										</span>
									</TooltipTrigger>
									<TooltipContent>
										<TooltipTitle>{t("agent.browser.tooltip-title")}</TooltipTitle>
										<TooltipText className="block">{t("agent.browser.tooltip-text")}</TooltipText>
										{!isTauri && (
											<TooltipText className="block mt-1">
												{t("agent.browser.tooltip-desktop-only")}
											</TooltipText>
										)}
									</TooltipContent>
								</Tooltip>
							</div>
						)}

						{modelPickAvailable && (models.length > 0 || isModelsLoading) && (
							<div className="min-w-0">
								<ChatModelMenu
									disabled={sending}
									isModelsLoading={isModelsLoading}
									models={models}
									onModelChange={onModelChange}
								/>
							</div>
						)}

						{selectedSkill && (
							<div className="flex items-center gap-1 text-primary ml-1 min-w-0">
								<Tag
									buttonClassName="min-w-0 max-w-full overflow-hidden !shadow-none shadow-soft-none hover:!shadow-none hover:shadow-soft-none active:!shadow-none active:shadow-soft-none focus:!shadow-none focus:shadow-soft-none"
									className="min-w-0 max-w-full"
									containerClassName="w-auto min-w-0 max-w-full"
									onClose={() => onSkillChange(null)}
									onLabelClick={onSkillTagClick}
									startIcon="wrench"
									status="info"
								>
									<OverflowTooltip className="truncate h-6 py-1 min-w-0">
										{selectedSkill.name}
									</OverflowTooltip>
								</Tag>
							</div>
						)}
					</div>
					<div className="flex items-center gap-1 shrink-0">
						<SessionContextUsage sending={sending} />

						{(dictation.available || dictation.state !== "idle") && (
							<DictationControls dictation={dictation} disabled={disabled} />
						)}

						{sending && <ComposerButton icon="square" label={t("cancel")} onClick={onCancel} />}

						{(!sending || hasContent) && (
							<ComposerButton
								disabled={!hasContent || disabled || dictationBusy}
								icon="arrow-up"
								label={sending ? t("agent.queue.add") : t("send")}
								onClick={() => submit()}
								shortcut={sending ? "Enter" : "Mod-Enter"}
								steerShortcut={sending}
							/>
						)}
					</div>
				</div>
			</div>
		</div>
	);
};

export { ChatInput };
