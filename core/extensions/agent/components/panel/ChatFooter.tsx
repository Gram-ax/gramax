import type { AttachFiles } from "@ext/agent/components/hooks/useAttachFiles";
import { useChatComposerDisabled } from "@ext/agent/components/hooks/useChatComposerDisabled";
import { useDictation } from "@ext/agent/components/hooks/useDictation";
import { useOpenAgentSkill } from "@ext/agent/components/skills/useOpenAgentSkill";
import {
	recheckAgentChatAvailability,
	useAgentChatHealthcheck,
} from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { setSessionSelectedModel, useActiveSessionId } from "@ext/agent/components/store/AgentStore";
import type { AiAgentModel } from "@ext/agent/llm";
import t from "@ext/localization/locale/translate";
import { useOpenTool } from "@ext/workspaceTools/components"; // workspace-tools seam
import { memo, useCallback } from "react";
import { AgentErrorAlert } from "../message/AgentErrorAlert";
import { ChatSessionError } from "../message/ChatSessionError";
import { useChatInput } from "../store/ChatStore";
import { getAgentUnavailableStatus, getAgentUnavailableText } from "../utils/agentErrorMessages";
import { ChatInput } from "./ChatInput";

export const ChatFooter = memo(({ attach }: { attach: AttachFiles }) => {
	const {
		attachments,
		isSending,
		catalogName,
		selectedSkill,
		browserAllowed,
		onSubmit,
		onCancel,
		onSkillChange,
		onBrowserAllowedChange,
	} = useChatInput();
	const healthcheck = useAgentChatHealthcheck();
	const unavailableText = healthcheck.status === "unavailable" ? getAgentUnavailableText(healthcheck) : null;
	const unavailableStatus = getAgentUnavailableStatus(healthcheck);
	const isModelsLoading = healthcheck.status === "checking";
	const disabled = useChatComposerDisabled();
	const activeSessionId = useActiveSessionId();
	const dictation = useDictation(attach);

	const openSkill = useOpenAgentSkill();

	const handleModelChange = useCallback(
		(model: AiAgentModel) => {
			if (activeSessionId) setSessionSelectedModel(activeSessionId, { type: model.type, name: model.name });
		},
		[activeSessionId],
	);

	const openWorkspaceSkill = useOpenTool("skill"); // workspace-tools seam

	const handleSkillTagClick = useCallback(async () => {
		if (!selectedSkill) return;
		if (selectedSkill.workspaceId) return openWorkspaceSkill(selectedSkill.workspaceId);
		await openSkill(selectedSkill.name);
	}, [selectedSkill, openSkill, openWorkspaceSkill]);

	return (
		<div className="shrink-0 pb-2 px-2">
			<ChatSessionError />
			{unavailableText && (
				<AgentErrorAlert
					action={
						unavailableStatus === "error"
							? { label: t("agent.error.retry"), onClick: recheckAgentChatAvailability }
							: undefined
					}
					className="mb-2"
					status={unavailableStatus}
					text={unavailableText}
				/>
			)}
			<ChatInput
				attach={attach}
				attachments={attachments}
				browserAllowed={browserAllowed}
				catalogName={catalogName}
				dictation={dictation}
				disabled={disabled}
				isModelsLoading={isModelsLoading}
				modelPickAvailable={healthcheck.modelPickAvailable ?? isModelsLoading}
				models={healthcheck.models ?? []}
				onBrowserAllowedChange={onBrowserAllowedChange}
				onCancel={onCancel ?? undefined}
				onModelChange={handleModelChange}
				onSkillChange={onSkillChange}
				onSkillTagClick={handleSkillTagClick}
				onSubmit={onSubmit}
				selectedSkill={selectedSkill}
				sending={isSending}
			/>
		</div>
	);
});
