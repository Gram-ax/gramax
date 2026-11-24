import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useAgentChatVisibility } from "@ext/agent/components/hooks/useAgentChatVisibility";
import { useAgentChatHealthcheck } from "@ext/agent/components/store/AgentChatHealthcheckStore";

// ML-1106 legacy AI: text generation, prompts, prettify, mic transcription, file transcription. Hidden when the agent is available.
export const useLegacyAiAvailable = (): boolean => {
	const conf = PageDataContextService.value?.conf;
	const { showToggle: isAgentAvailable } = useAgentChatVisibility();
	const { status: healthcheckStatus } = useAgentChatHealthcheck();
	const isGesAgentPending =
		!!conf?.enterprise?.gesUrl && (healthcheckStatus === "idle" || healthcheckStatus === "checking");

	return !!conf?.ai?.enabled && !isAgentAvailable && !isGesAgentPending;
};
