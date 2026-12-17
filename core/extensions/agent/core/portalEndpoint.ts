import {
	type AgentLlmEndpoint,
	type AgentLlmImageRecognitionModel,
	type AiAgentModel,
	resolveReasoningEffort,
} from "@ext/agent/llm";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import assert from "assert";

export type PortalAgentConfig = { gesUrl: string; modelId: string; reasoningEffort: string; secret: string };

export type DocportalAgentHealthcheck = {
	enabled: boolean;
	available: boolean;
	models?: AiAgentModel[];
	modelPickAvailable?: boolean;
};

const CACHE_TTL_MS = 60_000;

export type PortalAgentState = {
	enabled: boolean;
	model: AiAgentModel | null;
	imageRecognitionModel?: AiAgentModel;
};

let cached: { ts: number; state: Promise<PortalAgentState> } | null = null;

const findConfiguredModel = async ({ gesUrl, modelId, secret }: PortalAgentConfig): Promise<PortalAgentState> => {
	const api = new EnterpriseApi(gesUrl);
	const verdict = await api.healthcheckAiAgent(secret);
	if (verdict !== "available") return { enabled: verdict === "failed", model: null };

	const result = await api.listAiAgentModels(secret);
	if (!result) return { enabled: true, model: null };
	const model = result.models.find((model) => model.id === modelId) ?? null;
	return { enabled: model !== null, model, imageRecognitionModel: result.imageRecognitionModel };
};

export const getPortalAgentState = async (config: PortalAgentConfig): Promise<PortalAgentState> => {
	if (!config.gesUrl || !config.modelId || !config.secret) return { enabled: false, model: null };
	if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.state;

	const state = findConfiguredModel(config).catch(() => ({ enabled: true, model: null }));
	cached = { ts: Date.now(), state };
	const result = await state;
	if (result.enabled && !result.model && cached?.state === state) cached = null;
	return result;
};

export const resetPortalAgentStateCache = (): void => {
	cached = null;
};

export const toPortalHealthcheck = ({ enabled, model }: PortalAgentState): DocportalAgentHealthcheck => {
	if (!model) return { enabled, available: false };
	return {
		enabled,
		available: true,
		models: [{ ...model, reasoningPick: { available: false } }],
		modelPickAvailable: false,
	};
};

const toImageRecognitionModel = (model: AiAgentModel): AgentLlmImageRecognitionModel => ({
	model: model.id,
	modelType: model.type,
	modelName: model.name,
	protocol: model.protocol,
});

export const toPortalEndpoint = (
	{ gesUrl, reasoningEffort, secret }: PortalAgentConfig,
	model: AiAgentModel | null,
	imageRecognitionModel?: AiAgentModel,
): AgentLlmEndpoint => {
	assert(model, "agent/docportal: agent_not_configured");

	const baseUrl = gesUrl.replace(/\/+$/, "");
	return {
		kind: "enterprise",
		url: `${baseUrl}/ai-agent/chat`,
		audioUrl: `${baseUrl}/ai-agent/audio`,
		token: secret,
		model: model.id,
		modelType: model.type,
		modelName: model.name,
		protocol: model.protocol,
		reasoningEffort: resolveReasoningEffort(model, reasoningEffort),
		...(imageRecognitionModel ? { imageRecognitionModel: toImageRecognitionModel(imageRecognitionModel) } : {}),
	};
};
