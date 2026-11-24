import { parseAgentLlmEndpoint } from "./agentLlmEndpoint";

describe("parseAgentLlmEndpoint", () => {
	it("keeps the selected model of an enterprise cloud endpoint", () => {
		const endpoint = parseAgentLlmEndpoint({
			kind: "enterpriseCloud",
			url: "https://cloud.example.com",
			audioUrl: "https://cloud.example.com/ai-agent/audio",
			model: "0",
			modelType: "openai",
			modelName: "gpt-5.6-sol",
			protocol: "openai-responses",
			reasoningEffort: "high",
		});

		expect(endpoint).toEqual({
			kind: "enterpriseCloud",
			url: "https://cloud.example.com",
			audioUrl: "https://cloud.example.com/ai-agent/audio",
			model: "0",
			modelType: "openai",
			modelName: "gpt-5.6-sol",
			protocol: "openai-responses",
			reasoningEffort: "high",
		});
	});

	it("keeps the image recognition model of an enterprise endpoint", () => {
		const imageRecognitionModel = {
			model: "3",
			modelType: "anthropic",
			modelName: "vision",
			protocol: "anthropic-messages",
		};

		const endpoint = parseAgentLlmEndpoint({
			kind: "enterprise",
			url: "https://enterprise.example.com",
			audioUrl: "https://enterprise.example.com/ai-agent/audio",
			token: "t",
			model: "0",
			modelType: "openai",
			modelName: "gpt",
			protocol: "openai-responses",
			imageRecognitionModel: { ...imageRecognitionModel, reasoningEffort: "high" },
		});

		expect(endpoint).toMatchObject({ model: "0", imageRecognitionModel });
		expect(endpoint).not.toHaveProperty("imageRecognitionModel.reasoningEffort");
	});

	it("rejects an enterprise endpoint when the image recognition model has no protocol", () => {
		expect(() =>
			parseAgentLlmEndpoint({
				kind: "enterprise",
				url: "https://enterprise.example.com",
				audioUrl: "https://enterprise.example.com/ai-agent/audio",
				token: "t",
				model: "0",
				modelType: "openai",
				modelName: "gpt",
				protocol: "openai-responses",
				imageRecognitionModel: { model: "3", modelType: "anthropic", modelName: "vision" },
			}),
		).toThrow();
	});

	it.each([
		["the model is missing", { modelType: "openai", modelName: "gpt", protocol: "openai-responses" }],
		[
			"the model type is unknown",
			{ model: "0", modelType: "gemini", modelName: "gpt", protocol: "openai-responses" },
		],
		["the protocol is missing", { model: "0", modelType: "openai", modelName: "gpt" }],
		["the protocol is unknown", { model: "0", modelType: "openai", modelName: "gpt", protocol: "openai-realtime" }],
		[
			"the reasoning effort is not a string",
			{ model: "0", modelType: "openai", modelName: "gpt", protocol: "openai-responses", reasoningEffort: 1 },
		],
	])("rejects an enterprise endpoint when %s", (_, selection) => {
		expect(() =>
			parseAgentLlmEndpoint({
				kind: "enterprise",
				url: "https://enterprise.example.com",
				audioUrl: "https://enterprise.example.com/ai-agent/audio",
				token: "t",
				...selection,
			}),
		).toThrow();
	});

	it.each([
		["missing", undefined],
		["not a string", 1],
	])("rejects an enterprise cloud endpoint when the audio URL is %s", (_, audioUrl) => {
		expect(() =>
			parseAgentLlmEndpoint({
				kind: "enterpriseCloud",
				url: "https://cloud.example.com",
				audioUrl,
				model: "0",
				modelType: "openai",
				modelName: "gpt",
				protocol: "openai-responses",
			}),
		).toThrow("Invalid agent audio URL");
	});

	it("keeps a chat completions direct endpoint without a model selection", () => {
		const endpoint = parseAgentLlmEndpoint({
			kind: "direct",
			url: "https://direct.example.com",
			apiKey: "key",
			protocol: "openai-completions",
			model: "0",
		});

		expect(endpoint).toEqual({
			kind: "direct",
			url: "https://direct.example.com",
			apiKey: "key",
			protocol: "openai-completions",
		});
	});

	it("rejects a direct endpoint with another protocol", () => {
		expect(() =>
			parseAgentLlmEndpoint({
				kind: "direct",
				url: "https://direct.example.com",
				apiKey: "key",
				protocol: "openai-responses",
			}),
		).toThrow();
	});
});
