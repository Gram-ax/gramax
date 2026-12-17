import { getExecutingEnvironment } from "@app/resolveModule/env";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useAgentChatHealthcheck } from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { useSyncExternalStore } from "react";

export const AGENT_BROWSER_REVEAL_ENABLED_KEY = "agent-browser-reveal-enabled";

const subscribeStorage = (notify: () => void): (() => void) => {
	if (typeof window === "undefined") return () => {};
	window.addEventListener("storage", notify);
	return () => window.removeEventListener("storage", notify);
};

export const getAgentBrowserRevealEnabledSnapshot = (): boolean =>
	typeof window !== "undefined" && window.localStorage?.getItem(AGENT_BROWSER_REVEAL_ENABLED_KEY) === "true";

const getServerSnapshot = (): boolean => false;

const useAgentBrowserRevealEnabled = (): boolean =>
	useSyncExternalStore(subscribeStorage, getAgentBrowserRevealEnabledSnapshot, getServerSnapshot);

export interface AgentChatVisibility {
	showToggle: boolean;
	showBrowserReveal: boolean;
}

export const useAgentChatVisibility = (isPanelOpen = false): AgentChatVisibility => {
	const { isWeb, isTauri } = usePlatform();
	const conf = PageDataContextService.value?.conf;
	const isGes = !!conf?.enterprise?.gesUrl;
	const isGesCloud = Boolean(conf?.enterpriseCloud?.url && conf?.enterpriseCloud?.enabled);
	const { status: healthcheckStatus, target, docportalEnabled } = useAgentChatHealthcheck();
	const browserRevealEnabled = useAgentBrowserRevealEnabled();

	const isGesAgentAvailable = isGes && healthcheckStatus === "available";
	const isEditorPlatform = isWeb || isTauri;
	const isAvailable =
		getExecutingEnvironment() === "docportal"
			? isPanelOpen || (isGes && target === "docportal" && docportalEnabled === true)
			: isEditorPlatform && (isGesCloud || isGesAgentAvailable);

	return {
		showToggle: isAvailable,
		showBrowserReveal: browserRevealEnabled,
	};
};
