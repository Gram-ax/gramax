import { AgentLlmAdapter } from "./agentLlmAdapter";
import type { AgentLlmModelSelection } from "./agentLlmEndpoint";

const MODEL_SELECTION: AgentLlmModelSelection = {
	model: "0",
	modelType: "openai",
	modelName: "gpt-5.6-sol",
	protocol: "openai-responses",
};

describe("AgentLlmAdapter", () => {
	it("configures direct endpoint", () => {
		const adapter = new AgentLlmAdapter({
			kind: "direct",
			url: "https://direct.example.com",
			apiKey: "direct-key",
			protocol: "openai-completions",
		});

		expect({
			url: adapter.url,
			credentials: adapter.credentials,
			isAuthenticationConfigured: adapter.isAuthenticationConfigured(),
			headers: adapter.getHeaders(),
		}).toEqual({
			url: "https://direct.example.com",
			credentials: "same-origin",
			isAuthenticationConfigured: true,
			headers: {
				Accept: "text/event-stream",
				Authorization: "Bearer direct-key",
				"Content-Type": "application/json",
			},
		});
	});

	it("configures enterprise endpoint", () => {
		const adapter = new AgentLlmAdapter({
			kind: "enterprise",
			url: "https://enterprise.example.com",
			audioUrl: "https://example.test/ai-agent/audio",
			token: "enterprise-token",
			...MODEL_SELECTION,
		});

		expect({
			url: adapter.url,
			credentials: adapter.credentials,
			isAuthenticationConfigured: adapter.isAuthenticationConfigured(),
			headers: adapter.getHeaders(),
		}).toEqual({
			url: "https://enterprise.example.com",
			credentials: "same-origin",
			isAuthenticationConfigured: true,
			headers: {
				Accept: "text/event-stream",
				Authorization: "Bearer enterprise-token",
				"Content-Type": "application/json",
			},
		});
	});

	it("configures enterprise cloud endpoint", () => {
		const adapter = new AgentLlmAdapter({
			kind: "enterpriseCloud",
			url: "https://cloud.example.com",
			audioUrl: "https://example.test/ai-agent/audio",
			...MODEL_SELECTION,
		});

		expect({
			url: adapter.url,
			credentials: adapter.credentials,
			isAuthenticationConfigured: adapter.isAuthenticationConfigured(),
			headers: adapter.getHeaders(),
		}).toEqual({
			url: "https://cloud.example.com",
			credentials: "include",
			isAuthenticationConfigured: true,
			headers: {
				Accept: "text/event-stream",
				"Content-Type": "application/json",
			},
		});
	});

	it.each([
		{
			kind: "direct" as const,
			url: "https://direct.example.com",
			apiKey: "",
			protocol: "openai-completions" as const,
		},
		{
			kind: "enterprise" as const,
			url: "https://enterprise.example.com",
			audioUrl: "https://enterprise.example.com/ai-agent/audio",
			token: "",
			...MODEL_SELECTION,
		},
	])("reports missing authentication for $kind endpoint", (endpoint) => {
		const adapter = new AgentLlmAdapter(endpoint);

		expect(adapter.isAuthenticationConfigured()).toBe(false);
	});

	it("exposes the selected model and its protocol for enterprise/enterpriseCloud endpoints", () => {
		const adapter = new AgentLlmAdapter({
			kind: "enterpriseCloud",
			url: "https://cloud.example.com",
			audioUrl: "https://example.test/ai-agent/audio",
			...MODEL_SELECTION,
		});

		expect(adapter.model).toBe("0");
		expect(adapter.protocol).toBe("openai-responses");
	});

	it("has no model and uses chat completions for the direct endpoint", () => {
		const adapter = new AgentLlmAdapter({
			kind: "direct",
			url: "https://direct.example.com",
			apiKey: "key",
			protocol: "openai-completions",
		});

		expect(adapter.model).toBeUndefined();
		expect(adapter.protocol).toBe("openai-completions");
		expect(adapter.reasoningEffort).toBeUndefined();
	});

	it("exposes the selected reasoning effort for enterprise/enterpriseCloud endpoints", () => {
		const adapter = new AgentLlmAdapter({
			kind: "enterprise",
			url: "https://enterprise.example.com",
			audioUrl: "https://example.test/ai-agent/audio",
			token: "token",
			...MODEL_SELECTION,
			reasoningEffort: "high",
		});

		expect(adapter.reasoningEffort).toBe("high");
	});
});
