import { AgentLlmClient } from "./agentLlmClient";
import type { AiApiProtocol } from "./agentLlmModel";
import { AnthropicLlmEventMapper } from "./anthropic/agentLlmAnthropicEventMapper";
import { OpenAiAgentLlmEventMapper } from "./openAi/agentLlmOpenAiEventMapper";
import { OpenAiResponsesLlmEventMapper } from "./openAiResponses/agentLlmOpenAiResponsesEventMapper";

describe("AgentLlmClient.create", () => {
	it.each<[AiApiProtocol, unknown]>([
		["openai-completions", OpenAiAgentLlmEventMapper],
		["openai-responses", OpenAiResponsesLlmEventMapper],
		["anthropic-messages", AnthropicLlmEventMapper],
	])("uses the %s mapper for the selected model", (protocol, mapperClass) => {
		const client = AgentLlmClient.create({
			kind: "enterpriseCloud",
			url: "https://cloud.example.com",
			audioUrl: "https://example.test/ai-agent/audio",
			model: "0",
			modelType: protocol === "anthropic-messages" ? "anthropic" : "openai",
			modelName: "model",
			protocol,
		});

		expect(client.mapper).toBeInstanceOf(mapperClass);
	});

	it("uses the chat completions mapper for the direct endpoint", () => {
		const client = AgentLlmClient.create({
			kind: "direct",
			url: "https://direct.example.com",
			apiKey: "key",
			protocol: "openai-completions",
		});

		expect(client.mapper).toBeInstanceOf(OpenAiAgentLlmEventMapper);
	});
});
