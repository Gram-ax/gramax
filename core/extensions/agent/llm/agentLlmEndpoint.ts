import { type AiApiProtocol, type AiModelType, isAiApiProtocol } from "./agentLlmModel";

export type AgentLlmModelSelection = {
	model: string;
	modelType: AiModelType;
	modelName: string;
	protocol: AiApiProtocol;
	reasoningEffort?: string;
};

export type AgentLlmImageRecognitionModel = Omit<AgentLlmModelSelection, "reasoningEffort">;

type AgentLlmServerModels = AgentLlmModelSelection & { imageRecognitionModel?: AgentLlmImageRecognitionModel };

type AgentLlmServerEndpoint = AgentLlmServerModels & { audioUrl: string };

export type AgentLlmEndpoint =
	| { kind: "direct"; url: string; apiKey: string; protocol: "openai-completions" }
	| ({ kind: "enterprise"; url: string; token: string } & AgentLlmServerEndpoint)
	| ({ kind: "enterpriseCloud"; url: string } & AgentLlmServerEndpoint);

export const parseAgentLlmEndpoint = (value: unknown): AgentLlmEndpoint => {
	if (!value || typeof value !== "object") throw new Error("Invalid agent LLM endpoint");

	const endpoint = value as Record<string, unknown>;
	if (typeof endpoint.url !== "string") throw new Error("Invalid agent LLM endpoint URL");

	switch (endpoint.kind) {
		case "direct":
			if (typeof endpoint.apiKey !== "string") throw new Error("Invalid direct agent LLM API key");
			if (endpoint.protocol !== "openai-completions") throw new Error("Invalid direct agent LLM protocol");
			return { kind: endpoint.kind, url: endpoint.url, apiKey: endpoint.apiKey, protocol: endpoint.protocol };
		case "enterprise":
			if (typeof endpoint.token !== "string") throw new Error("Invalid enterprise agent LLM token");
			return { kind: endpoint.kind, url: endpoint.url, token: endpoint.token, ...parseServerEndpoint(endpoint) };
		case "enterpriseCloud":
			return { kind: endpoint.kind, url: endpoint.url, ...parseServerEndpoint(endpoint) };
		default:
			throw new Error("Invalid agent LLM endpoint kind");
	}
};

const parseServerEndpoint = (endpoint: Record<string, unknown>): AgentLlmServerEndpoint => {
	if (typeof endpoint.audioUrl !== "string") throw new Error("Invalid agent audio URL");
	return { ...parseServerModels(endpoint), audioUrl: endpoint.audioUrl };
};

const parseServerModels = (endpoint: Record<string, unknown>): AgentLlmServerModels => {
	const { reasoningEffort, imageRecognitionModel } = endpoint;
	if (!isOptionalString(reasoningEffort)) throw new Error("Invalid agent LLM reasoning effort");
	if (imageRecognitionModel === undefined) return { ...parseModel(endpoint), reasoningEffort };
	if (!imageRecognitionModel || typeof imageRecognitionModel !== "object")
		throw new Error("Invalid agent LLM image recognition model");
	return {
		...parseModel(endpoint),
		reasoningEffort,
		imageRecognitionModel: parseModel(imageRecognitionModel as Record<string, unknown>),
	};
};

const parseModel = (value: Record<string, unknown>): AgentLlmImageRecognitionModel => {
	const { model, modelType, modelName, protocol } = value;
	if (typeof model !== "string" || typeof modelName !== "string") throw new Error("Invalid agent LLM model");
	if (modelType !== "openai" && modelType !== "anthropic") throw new Error("Invalid agent LLM model type");
	if (!isAiApiProtocol(protocol)) throw new Error("Invalid agent LLM protocol");
	return { model, modelType, modelName, protocol };
};

const isOptionalString = (value: unknown): value is string | undefined =>
	value === undefined || typeof value === "string";
