import type { AiAgentModel } from "@ext/agent/llm";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import {
	getPortalAgentState,
	resetPortalAgentStateCache,
	toPortalEndpoint,
	toPortalHealthcheck,
} from "./portalEndpoint";

const model: AiAgentModel = {
	id: "gpt",
	name: "gpt-name",
	title: "GPT",
	type: "openai",
	protocol: "openai-completions",
	reasoningPick: { available: true, default: "low", values: ["low", "medium"] },
};

const visionModel: AiAgentModel = {
	id: "vision",
	name: "vision-name",
	title: "Vision",
	type: "anthropic",
	protocol: "anthropic-messages",
	reasoningPick: { available: false },
};

const config = { gesUrl: "https://ges.local/", modelId: "gpt", reasoningEffort: "medium", secret: "portal-secret" };

describe("getPortalAgentState", () => {
	afterEach(() => {
		resetPortalAgentStateCache();
		jest.restoreAllMocks();
	});

	it("retries temporary failures and disables the agent when GES refuses access", async () => {
		jest.spyOn(EnterpriseApi.prototype, "healthcheckAiAgent")
			.mockResolvedValueOnce("failed")
			.mockResolvedValueOnce("available")
			.mockResolvedValueOnce("unavailable");
		jest.spyOn(EnterpriseApi.prototype, "listAiAgentModels").mockResolvedValueOnce(null);

		await expect(getPortalAgentState(config)).resolves.toEqual({ enabled: true, model: null });
		await expect(getPortalAgentState(config)).resolves.toEqual({ enabled: true, model: null });
		await expect(getPortalAgentState(config)).resolves.toEqual({ enabled: false, model: null });
	});

	it("keeps the image recognition model from GES", async () => {
		jest.spyOn(EnterpriseApi.prototype, "healthcheckAiAgent").mockResolvedValueOnce("available");
		jest.spyOn(EnterpriseApi.prototype, "listAiAgentModels").mockResolvedValueOnce({
			models: [model],
			modelPickAvailable: false,
			imageRecognitionModel: visionModel,
		});

		await expect(getPortalAgentState(config)).resolves.toEqual({
			enabled: true,
			model,
			imageRecognitionModel: visionModel,
		});
	});
});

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

	it("includes the image recognition model when configured", () => {
		expect(toPortalEndpoint(config, model, visionModel)).toMatchObject({
			imageRecognitionModel: {
				model: "vision",
				modelType: "anthropic",
				modelName: "vision-name",
				protocol: "anthropic-messages",
			},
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
		expect(toPortalHealthcheck({ enabled: false, model: null })).toEqual({ enabled: false, available: false });
	});

	it("keeps a configured agent enabled while its model cannot be fetched", () => {
		expect(toPortalHealthcheck({ enabled: true, model: null })).toEqual({ enabled: true, available: false });
	});

	it("offers the configured model without any pick", () => {
		expect(toPortalHealthcheck({ enabled: true, model })).toEqual({
			enabled: true,
			available: true,
			models: [{ ...model, reasoningPick: { available: false } }],
			modelPickAvailable: false,
		});
	});
});
