import { type AiAgentModel, parseAiAgentModelsResponse, resolveReasoningEffort } from "./agentLlmModel";

const createModel = (reasoningPick: AiAgentModel["reasoningPick"]): AiAgentModel => ({
	id: "0",
	type: "openai",
	name: "deepseek-v4-flash",
	title: "deepseek V4 Flash",
	reasoningPick,
	protocol: "openai-completions",
});

describe("resolveReasoningEffort", () => {
	const model = createModel({ available: true, default: "low", values: ["low", "high"] });

	it("returns undefined when the model has no reasoning pick", () => {
		expect(resolveReasoningEffort(createModel({ available: false }), "high")).toBeUndefined();
	});

	it("keeps a stored effort supported by the model", () => {
		expect(resolveReasoningEffort(model, "high")).toBe("high");
	});

	it("falls back to the default when the stored effort is not supported", () => {
		expect(resolveReasoningEffort(model, "max")).toBe("low");
	});

	it("falls back to the default when nothing is stored", () => {
		expect(resolveReasoningEffort(model, undefined)).toBe("low");
	});
});

describe("parseAiAgentModelsResponse", () => {
	const serverModel = {
		id: "0",
		type: "openai" as const,
		name: "gpt-5.6-sol",
		title: "GPT",
		reasoningPick: { available: false as const },
	};

	it("keeps the protocol sent by the server", () => {
		const response = parseAiAgentModelsResponse({
			models: [{ ...serverModel, protocol: "openai-responses" }],
			modelPickAvailable: true,
		});

		expect(response).toEqual({
			models: [{ ...serverModel, protocol: "openai-responses" }],
			modelPickAvailable: true,
		});
	});

	it("keeps ordered model badges sent by the server", () => {
		const badges = [
			{ icon: "circle-check", tooltip: { en: "Best choice", ru: "Лучший выбор" } },
			{ icon: "circle-dollar-sign", tooltip: { en: "More expensive", ru: "Повышенная цена на модель" } },
		];

		const response = parseAiAgentModelsResponse({
			models: [{ ...serverModel, badges }],
			modelPickAvailable: true,
		});

		expect(response?.models[0].badges).toEqual(badges);
	});

	it.each([
		["openai", "openai-completions"],
		["anthropic", "anthropic-messages"],
	] as const)("derives the protocol of an %s model from an older server", (type, protocol) => {
		const response = parseAiAgentModelsResponse({ models: [{ ...serverModel, type }] });

		expect(response).toEqual({ models: [{ ...serverModel, type, protocol }], modelPickAvailable: false });
	});

	it.each([undefined, {}])("returns null without models: %p", (data) => {
		expect(parseAiAgentModelsResponse(data)).toBeNull();
	});
});
