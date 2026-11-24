import { getExecutingEnvironment } from "@app/resolveModule/env";
import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import {
	type AgentChatHealthcheckReason,
	type AgentChatTarget,
	setAgentChatHealthcheck,
	useAgentChatHealthcheck,
	useAgentChatHealthcheckStore,
} from "@ext/agent/components/store/AgentChatHealthcheckStore";
import type { AiAgentModel } from "@ext/agent/llm";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { useCallback, useEffect } from "react";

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
			const isGesRecheck =
				!!gesUrl &&
				previous.gesUrl === gesUrl &&
				(previous.status === "available" || previous.status === "unavailable");
			if (!isGesRecheck) {
				setAgentChatHealthcheck({ status: "checking", target, gesUrl });
			}

			let available = false;
			let failed = false;
			let reason: AgentChatHealthcheckReason | undefined;
			let models: AiAgentModel[] | undefined;
			let modelPickAvailable: boolean | undefined;
			let imageRecognitionModel: AiAgentModel | undefined;
			try {
				if (target === "docportal") {
					const res = await FetchService.fetch(apiUrlCreator.getAgentDocportalHealthcheckUrl());
					const result = res.ok ? await res.json() : null;
					available = !!result?.available;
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
			if (gesUrl && useAgentChatHealthcheckStore.getState().state.gesUrl !== gesUrl) return;

			setAgentChatHealthcheck(
				available
					? { status: "available", target, gesUrl, models, modelPickAvailable, imageRecognitionModel }
					: { status: "unavailable", target, gesUrl, reason },
			);
		},
		[apiUrlCreator, enterprise.gesUrl, enterpriseCloud.url, sourceDatas],
	);

	return { resolveTarget, runHealthcheck };
};

export const useAgentChatHealthcheckRunner = (isOpen: boolean) => {
	const { enterprise } = PageDataContextService.value.conf;
	const { status: healthcheckStatus } = useAgentChatHealthcheck();
	const { resolveTarget, runHealthcheck } = useRunAgentChatHealthcheck();

	useEffect(() => {
		if (getExecutingEnvironment() !== "docportal" || !enterprise.gesUrl || healthcheckStatus !== "idle") return;
		void runHealthcheck("docportal");
	}, [enterprise.gesUrl, healthcheckStatus, runHealthcheck]);

	// To run healthcheck if panel is already opened in catalog page without clicking the button
	useEffect(() => {
		if (!isOpen || healthcheckStatus !== "idle") return;
		const target = resolveTarget();
		if (!target) return;
		void runHealthcheck(target);
	}, [isOpen, healthcheckStatus, resolveTarget, runHealthcheck]);

	return { resolveTarget, runHealthcheck };
};
