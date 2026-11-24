import type { AiAgentModel } from "@ext/agent/llm";
import { toPortalEndpoint, toPortalHealthcheck } from "./portalEndpoint";

const model: AiAgentModel = {
	id: "gpt",
	name: "gpt-name",
	title: "GPT",
	type: "openai",
	protocol: "openai-completions",
	reasoningPick: { available: true, default: "low", values: ["low", "medium"] },
};

const config = { gesUrl: "https://ges.local/", modelId: "gpt", reasoningEffort: "medium", secret: "portal-secret" };

describe("toPortalEndpoint", () => {
	it("builds the GES endpoint from the configured model and effort", () => {
		expect(toPortalEndpoint(config, model)).toEqual({
			kind: "enterprise",
			url: "https://ges.local/ai-agent/chat",
			audioUrl: "https://ges.local/ai-agent/audio",
			token: "portal-secret",
			model: "gpt",
			modelType: "openai",
			modelName: "gpt-name",
			protocol: "openai-completions",
			reasoningEffort: "medium",
		});
	});

	it("falls back to the model default when the configured effort is not supported", () => {
		expect(toPortalEndpoint({ ...config, reasoningEffort: "max" }, model)).toMatchObject({
			reasoningEffort: "low",
		});
	});

	it("throws when GES does not offer the configured model", () => {
		expect(() => toPortalEndpoint(config, null)).toThrow("agent_not_configured");
	});
});

describe("toPortalHealthcheck", () => {
	it("is unavailable without a configured model", () => {
		expect(toPortalHealthcheck(null)).toEqual({ available: false });
	});

	it("offers the configured model without any pick", () => {
		expect(toPortalHealthcheck(model)).toEqual({
			available: true,
			models: [{ ...model, reasoningPick: { available: false } }],
			modelPickAvailable: false,
		});
	});
});
