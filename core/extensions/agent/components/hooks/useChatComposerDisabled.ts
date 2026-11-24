import { useAgentChatNotReady } from "@ext/agent/components/store/AgentChatHealthcheckStore";
import useChatStore from "@ext/agent/components/store/ChatStore";

export const useChatComposerDisabled = () => {
	const inputDisabled = useChatStore((s) => s.isSending || s.sessionLoading || !s.activeSessionId || s.hydrating);
	const agentNotReady = useAgentChatNotReady();
	return inputDisabled || agentNotReady;
};
