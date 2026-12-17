import { getExecutingEnvironment } from "@app/resolveModule/env";
import FetchService from "@core-ui/ApiServices/FetchService";
import isRefusal from "@core-ui/ApiServices/isRefusal";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import {
	type AgentChatHealthcheckReason,
	type AgentChatHealthcheckState,
	type AgentChatTarget,
	setAgentChatHealthcheck,
	useAgentChatHealthcheck,
	useAgentChatHealthcheckStore,
} from "@ext/agent/components/store/AgentChatHealthcheckStore";
import type { DocportalAgentHealthcheck } from "@ext/agent/core/portalEndpoint";
import type { AiAgentModel } from "@ext/agent/llm";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { useCallback, useEffect, useRef } from "react";

const DEFAULT_DOCPORTAL_REFRESH_INTERVAL = 10 * 60 * 1000;

export const useRunAgentChatHealthcheck = () => {
	const sourceDatas = SourceDataService.value;
	const { enterprise, enterpriseCloud } = PageDataContextService.value.conf;
	const apiUrlCreator = useApiUrlCreator();

	const resolveTarget = useCallback((): AgentChatTarget | null => {
		if (getExecutingEnvironment() === "docportal") return "docportal";
		if (enterprise.gesUrl) return "enterprise";
		if (enterpriseCloud.enabled && enterpriseCloud.url) return "enterprise-cloud";
		return null;
	}, [enterprise.gesUrl, enterpriseCloud.enabled, enterpriseCloud.url]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: sourceDatas is useContext under a getter, biome does not see it
	const runHealthcheck = useCallback(
		async (target: AgentChatTarget) => {
			const gesUrl = target === "enterprise" ? enterprise.gesUrl : undefined;
			const previous = useAgentChatHealthcheckStore.getState().state;
			const isDocportal = target === "docportal";
			const sameDocportal = isDocportal && previous.target === target;
			if (sameDocportal && previous.status === "checking") return;
			let docportalEnabled = sameDocportal ? previous.docportalEnabled : undefined;
			const isGesRecheck =
				!!gesUrl &&
				previous.gesUrl === gesUrl &&
				(previous.status === "available" || previous.status === "unavailable");
			const checking: AgentChatHealthcheckState = { status: "checking", target, gesUrl };
			if (isDocportal) checking.docportalEnabled = docportalEnabled;
			if (!isGesRecheck) setAgentChatHealthcheck(checking);

			let available = false;
			let failed = false;
			let reason: AgentChatHealthcheckReason | undefined;
			let models: AiAgentModel[] | undefined;
			let modelPickAvailable: boolean | undefined;
			let imageRecognitionModel: AiAgentModel | undefined;
			try {
				if (isDocportal) {
					const res = await FetchService.fetch<DocportalAgentHealthcheck>(
						apiUrlCreator.getAgentDocportalHealthcheckUrl(),
						undefined,
						undefined,
						undefined,
						false,
					);
					const result = res.ok ? await res.json() : null;
					available = !!result?.available;
					docportalEnabled = isRefusal(res.status)
						? false
						: (result?.enabled ?? (available || docportalEnabled));
					models = result?.models ?? undefined;
					modelPickAvailable = result?.modelPickAvailable;
				} else if (target === "enterprise") {
					const token = getEnterpriseSourceData(sourceDatas ?? [], enterprise.gesUrl)?.token ?? "";
					const api = new EnterpriseApi(enterprise.gesUrl);
					const verdict = await api.healthcheckAiAgent(token);
					available = verdict === "available";
					failed = verdict === "failed";
					if (available) {
						const result = await api.listAiAgentModels(token);
						failed = !result;
						models = result?.models ?? undefined;
						modelPickAvailable = result?.modelPickAvailable;
						imageRecognitionModel = result?.imageRecognitionModel;
					}
				} else if (target === "enterprise-cloud") {
					const api = new GesCloudApi(enterpriseCloud.url);
					const result = await api.healthcheckAiAgent();
					available = result.available;
					if (result.available === false) {
						reason = result.reason;
					} else {
						const modelsResult = await api.listAiAgentModels();
						models = modelsResult?.models ?? undefined;
						modelPickAvailable = modelsResult?.modelPickAvailable;
						imageRecognitionModel = modelsResult?.imageRecognitionModel;
					}
				}

				if (!models?.length) available = false;
			} catch {
				available = false;
				failed = true;
			}

			if (isGesRecheck && failed) return;
			const current = useAgentChatHealthcheckStore.getState().state;
			if (gesUrl && current.gesUrl !== gesUrl) return;
			if (isDocportal && current !== checking) return;

			const next: AgentChatHealthcheckState = available
				? { status: "available", target, gesUrl, models, modelPickAvailable, imageRecognitionModel }
				: { status: "unavailable", target, gesUrl, reason };
			if (isDocportal) next.docportalEnabled = docportalEnabled;
			setAgentChatHealthcheck(next);
		},
		[apiUrlCreator, enterprise.gesUrl, enterpriseCloud.url, sourceDatas],
	);

	return { resolveTarget, runHealthcheck };
};

export const useAgentChatHealthcheckRunner = (isOpen: boolean) => {
	const { enterprise } = PageDataContextService.value.conf;
	const { status: healthcheckStatus } = useAgentChatHealthcheck();
	const { resolveTarget, runHealthcheck } = useRunAgentChatHealthcheck();
	const runHealthcheckRef = useRef(runHealthcheck);
	runHealthcheckRef.current = runHealthcheck;
	const refreshInterval = enterprise.refreshInterval ?? DEFAULT_DOCPORTAL_REFRESH_INTERVAL;

	useEffect(() => {
		if (getExecutingEnvironment() !== "docportal" || !enterprise.gesUrl || healthcheckStatus !== "idle") return;
		void runHealthcheck("docportal");
	}, [enterprise.gesUrl, healthcheckStatus, runHealthcheck]);

	useEffect(() => {
		if (getExecutingEnvironment() !== "docportal" || !enterprise.gesUrl || isOpen) return;

		let lastCheck = Date.now();
		const check = () => {
			if (document.visibilityState !== "visible") return;
			lastCheck = Date.now();
			if (useAgentChatHealthcheckStore.getState().state.status === "checking") return;
			void runHealthcheckRef.current("docportal");
		};
		const checkOnReturn = () => {
			if (Date.now() - lastCheck >= refreshInterval) check();
		};

		const timer = setInterval(check, refreshInterval);
		document.addEventListener("visibilitychange", checkOnReturn);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", checkOnReturn);
		};
	}, [enterprise.gesUrl, isOpen, refreshInterval]);

	// To run healthcheck if panel is already opened in catalog page without clicking the button
	useEffect(() => {
		if (!isOpen || healthcheckStatus !== "idle") return;
		const target = resolveTarget();
		if (!target) return;
		void runHealthcheck(target);
	}, [isOpen, healthcheckStatus, resolveTarget, runHealthcheck]);

	return { resolveTarget, runHealthcheck };
};
