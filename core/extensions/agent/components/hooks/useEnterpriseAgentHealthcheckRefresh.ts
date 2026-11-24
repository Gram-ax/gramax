import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useRunAgentChatHealthcheck } from "@ext/agent/components/hooks/useAgentChatHealthcheckRunner";
import { useAgentChatHealthcheckStore } from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { useEffect, useRef } from "react";

const DEFAULT_REFRESH_INTERVAL = 10 * 60 * 1000;

const useEnterpriseAgentHealthcheckRefresh = () => {
	const { isWeb, isTauri } = usePlatform();
	const { enterprise } = PageDataContextService.value.conf;
	const { runHealthcheck } = useRunAgentChatHealthcheck();
	const runHealthcheckRef = useRef(runHealthcheck);
	runHealthcheckRef.current = runHealthcheck;

	const gesUrl = isWeb || isTauri ? enterprise.gesUrl : undefined;
	const interval = enterprise.refreshInterval ?? DEFAULT_REFRESH_INTERVAL;

	useEffect(() => {
		if (!gesUrl) return;

		let lastCheck = 0;
		const check = () => {
			if (document.visibilityState !== "visible") return;
			lastCheck = Date.now();
			if (useAgentChatHealthcheckStore.getState().state.status === "checking") return;
			void runHealthcheckRef.current("enterprise");
		};
		const checkOnReturn = () => {
			if (Date.now() - lastCheck >= interval) check();
		};

		check();
		const timer = setInterval(check, interval);
		document.addEventListener("visibilitychange", checkOnReturn);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", checkOnReturn);
		};
	}, [gesUrl, interval]);
};

export default useEnterpriseAgentHealthcheckRefresh;
