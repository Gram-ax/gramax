import { type AgentLlmEndpoint, type AiAgentModel, resolveReasoningEffort } from "@ext/agent/llm";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import assert from "assert";

export type PortalAgentConfig = { gesUrl: string; modelId: string; reasoningEffort: string; secret: string };

export type DocportalAgentHealthcheck = {
	available: boolean;
	models?: AiAgentModel[];
	modelPickAvailable?: boolean;
};

const CACHE_TTL_MS = 60_000;

let cached: { ts: number; model: Promise<AiAgentModel | null> } | null = null;

const findConfiguredModel = async ({ gesUrl, modelId, secret }: PortalAgentConfig): Promise<AiAgentModel | null> => {
	if (!gesUrl || !modelId || !secret) return null;

	const api = new EnterpriseApi(gesUrl);
	if ((await api.healthcheckAiAgent(secret)) !== "available") return null;

	const result = await api.listAiAgentModels(secret);
	return result?.models.find((model) => model.id === modelId) ?? null;
};

export const getPortalAgentModel = (config: PortalAgentConfig): Promise<AiAgentModel | null> => {
	if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.model;

	const model = findConfiguredModel(config).catch(() => null);
	cached = { ts: Date.now(), model };
	return model;
};

export const toPortalHealthcheck = (model: AiAgentModel | null): DocportalAgentHealthcheck => {
	if (!model) return { available: false };
	return { available: true, models: [{ ...model, reasoningPick: { available: false } }], modelPickAvailable: false };
};

export const toPortalEndpoint = (
	{ gesUrl, reasoningEffort, secret }: PortalAgentConfig,
	model: AiAgentModel | null,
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
	};
};
