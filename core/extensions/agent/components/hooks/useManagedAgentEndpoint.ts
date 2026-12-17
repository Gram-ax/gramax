import { getExecutingEnvironment } from "@app/resolveModule/env";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import type {
	AgentLlmEndpoint,
	AgentLlmImageRecognitionModel,
	AgentLlmModelSelection,
	AiAgentModel,
} from "@ext/agent/llm";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { useMemo } from "react";
import { useAgentChatHealthcheck } from "../store/AgentChatHealthcheckStore";
import { type SelectedAgentModel, useSelectedAgentModel } from "./useSelectedAgentModel";

export type ManagedAgentLlmEndpoint = Exclude<AgentLlmEndpoint, { kind: "direct" }>;

const toImageRecognitionModel = (model: AiAgentModel): AgentLlmImageRecognitionModel => ({
	model: model.id,
	modelType: model.type,
	modelName: model.name,
	protocol: model.protocol,
});

const toModelSelection = ({ model, reasoningEffort }: SelectedAgentModel): AgentLlmModelSelection => ({
	model: model.id,
	modelType: model.type,
	modelName: model.name,
	protocol: model.protocol,
	reasoningEffort,
});

const getAgentChatUrl = (baseUrl: string | undefined) => {
	if (!baseUrl) return undefined;
	const trimmed = baseUrl.replace(/\/+$/, "");
	return `${trimmed}/ai-agent/chat`;
};

const getAgentAudioUrl = (baseUrl: string | undefined) => {
	if (!baseUrl) return undefined;
	const trimmed = baseUrl.replace(/\/+$/, "");
	return `${trimmed}/ai-agent/audio`;
};

const toManagedEndpoint = ({
	isPortal,
	gesUrl,
	gesToken,
	gesCloudUrl,
	modelSelection,
}: {
	isPortal: boolean;
	gesUrl?: string;
	gesToken: string;
	gesCloudUrl?: string;
	modelSelection: AgentLlmModelSelection & { imageRecognitionModel?: AgentLlmImageRecognitionModel };
}): ManagedAgentLlmEndpoint => {
	if (isPortal) return { kind: "enterprise", url: "", audioUrl: "", token: "", ...modelSelection };
	if (gesUrl)
		return {
			kind: "enterprise",
			url: getAgentChatUrl(gesUrl) ?? "",
			audioUrl: getAgentAudioUrl(gesUrl) ?? "",
			token: gesToken,
			...modelSelection,
		};
	return {
		kind: "enterpriseCloud",
		url: getAgentChatUrl(gesCloudUrl) ?? "",
		audioUrl: getAgentAudioUrl(gesCloudUrl) ?? "",
		...modelSelection,
	};
};

export const useManagedAgentEndpoint = (
	forNewSession = false,
): { isManaged: boolean; endpoint: ManagedAgentLlmEndpoint | null } => {
	const sourceDatas = SourceDataService.value;
	const { gesUrl } = PageDataContextService.value.conf.enterprise;
	const { url: gesCloudUrl, enabled: gesCloudEnabled } = PageDataContextService.value.conf.enterpriseCloud;
	const selection = useSelectedAgentModel(forNewSession);
	const { imageRecognitionModel } = useAgentChatHealthcheck();

	const isPortal = getExecutingEnvironment() === "docportal";
	const isManaged = isPortal || !!gesUrl || !!(gesCloudUrl && gesCloudEnabled);
	const gesToken = getEnterpriseSourceData(sourceDatas ?? [], gesUrl)?.token ?? "";

	const endpoint = useMemo(() => {
		if (!isManaged || !selection) return null;
		return toManagedEndpoint({
			isPortal,
			gesUrl,
			gesToken,
			gesCloudUrl,
			modelSelection: {
				...toModelSelection(selection),
				imageRecognitionModel: imageRecognitionModel && toImageRecognitionModel(imageRecognitionModel),
			},
		});
	}, [isManaged, isPortal, selection, gesUrl, gesToken, gesCloudUrl, imageRecognitionModel]);

	return { isManaged, endpoint };
};
