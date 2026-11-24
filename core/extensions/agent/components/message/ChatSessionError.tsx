import { getExecutingEnvironment } from "@app/resolveModule/env";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { AgentErrorAlert } from "@ext/agent/components/message/AgentErrorAlert";
import { useChatSessions } from "@ext/agent/components/store/ChatStore";
import { getAgentSessionErrorText } from "@ext/agent/components/utils/agentErrorMessages";
import t from "@ext/localization/locale/translate";

export const ChatSessionError = () => {
	const { sessionError } = useChatSessions();
	const { enabled, url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	if (!sessionError) return null;

	return (
		<AgentErrorAlert
			action={{ label: t("agent.error.retry"), onClick: sessionError.retry }}
			className="mb-2"
			text={getAgentSessionErrorText(getExecutingEnvironment() === "docportal", !!(enabled && gesCloudUrl))}
		/>
	);
};
