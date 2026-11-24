import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useDeferApi } from "@core-ui/hooks/useApi";
import { useAgentChatVisibility } from "@ext/agent/components/hooks/useAgentChatVisibility";
import { ChatDropdown } from "@ext/agent/components/panel/ChatDropdown";
import { useActiveSessionBrowser } from "@ext/agent/components/store/AgentStore";
import t from "@ext/localization/locale/translate";
import { PanelHeaderButton } from "@ui-kit/FloatingPanel";
import { memo, useCallback } from "react";
import { useChatHeaderActions } from "../store/ChatStore";

export const ChatHeader = memo(() => {
	const { sessions, activeSessionId, onSelectSession, onCloseTab, onRenameSession, onNewSession } =
		useChatHeaderActions();
	const browser = useActiveSessionBrowser();
	const { showBrowserReveal } = useAgentChatVisibility();
	const { call: callReveal } = useDeferApi({});

	const handleReveal = useCallback(() => {
		if (!activeSessionId) return Promise.resolve();

		return callReveal({
			url: (api) => api.getAgentBrowserRevealUrl(activeSessionId),
			opts: {
				method: Method.POST,
				mime: MimeTypes.json,
				consumeError: true,
			},
		});
	}, [activeSessionId, callReveal]);

	return (
		<>
			{showBrowserReveal && browser?.active && (
				<PanelHeaderButton
					icon="globe"
					label={t("agent.browser.tooltip")}
					onClick={() => void handleReveal()}
				/>
			)}
			<PanelHeaderButton
				icon="square-pen"
				label={t("agent.tooltips.new-chat")}
				onClick={onNewSession}
				showLabel
			/>
			<ChatDropdown
				activeId={activeSessionId}
				onClose={onCloseTab}
				onRename={onRenameSession}
				onSelect={onSelectSession}
				sessions={sessions}
			/>
		</>
	);
});
