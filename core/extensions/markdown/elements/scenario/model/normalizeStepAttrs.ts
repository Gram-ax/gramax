import type { ScenarioChoice, ScenarioDisplay, StepAttrs } from "@ext/markdown/elements/scenario/model/types";

const asString = (value: unknown): string => (typeof value === "string" ? value : "");

export const normalizeChoices = (value: unknown): ScenarioChoice[] => {
	if (!Array.isArray(value)) return [];
	return value
		.filter((choice) => choice && typeof choice === "object")
		.map((choice: Record<string, unknown>) => ({ to: asString(choice.to), text: asString(choice.text) }));
};

export const normalizeDisplay = (value: unknown): ScenarioDisplay => (value === "list" ? "list" : "buttons");

/** Step attributes come from markdown, from the editor and from the render tree; this is the one shape they all take. */
const normalizeStepAttrs = (attrs: Record<string, unknown>): StepAttrs => ({
	id: asString(attrs?.id),
	title: asString(attrs?.title),
	choices: normalizeChoices(attrs?.choices),
});

export default normalizeStepAttrs;
