import type TokenTransformerFunc from "@ext/markdown/core/edit/logic/Prosemirror/TokenTransformerFunc";
import type { Token } from "@ext/markdown/core/render/logic/Markdoc";
import { fillStepIds } from "@ext/markdown/elements/scenario/logic/stepId";
import type { ScenarioChoice } from "@ext/markdown/elements/scenario/model/types";

export const tokenAttrs = (token: { attrs?: unknown }): Record<string, unknown> => {
	if (!token?.attrs) return {};
	if (Array.isArray(token.attrs)) return Object.fromEntries(token.attrs as [string, unknown][]);
	return token.attrs as Record<string, unknown>;
};

/** The choices that belong to the step opened at `openIndex`; choices of nested steps stay with them. */
const collectChoices = (tokens: Token[], openIndex: number): ScenarioChoice[] => {
	const choices: ScenarioChoice[] = [];
	let depth = 0;
	for (let index = openIndex + 1; index < tokens.length; index++) {
		const token = tokens[index];
		if (token.type === "step_open") depth++;
		else if (token.type === "step_close") {
			if (depth === 0) break;
			depth--;
		} else if (token.type === "choice" && depth === 0) {
			const attrs = tokenAttrs(token);
			choices.push({ to: String(attrs.to ?? ""), text: String(attrs.text ?? "") });
		}
	}
	return choices;
};

/** The opening tokens of the steps of the scenario that holds the step opened at `openIndex`, nested ones aside. */
const sameScenarioSteps = (tokens: Token[], openIndex: number): Token[] => {
	let depth = 0;
	let start = -1;
	for (let index = openIndex - 1; index >= 0; index--) {
		const type = tokens[index].type;
		if (type === "scenario_close") depth++;
		else if (type === "scenario_open") {
			if (depth === 0) {
				start = index;
				break;
			}
			depth--;
		}
	}
	const steps: Token[] = [];
	depth = 0;
	for (let index = start + 1; index < tokens.length; index++) {
		const type = tokens[index].type;
		if (type === "scenario_open") depth++;
		else if (type === "scenario_close") {
			if (depth === 0) break;
			depth--;
		} else if (type === "step_open" && depth === 0) steps.push(tokens[index]);
	}
	return steps;
};

const stepId = (tokens: Token[], openIndex: number): string => {
	const steps = sameScenarioSteps(tokens, openIndex);
	return fillStepIds(steps.map(tokenAttrs))[steps.indexOf(tokens[openIndex])] ?? "";
};

/** Only choices stand between the step's tags: once they move into its attributes, the step would have no block. */
const hasOnlyChoices = (tokens: Token[], closeIndex: number): boolean => {
	let index = closeIndex - 1;
	while (tokens[index]?.type === "choice") index--;
	return tokens[index]?.type === "step_open";
};

/** A choice is stored as a self-closing tag, but in the editor it is part of its step: fold it into the step attributes. */
const scenarioTokensTransformer: TokenTransformerFunc = ({ token, tokens, id }) => {
	if (token.type === "choice") return [];
	// The editor saves a step with answers and no text this way; a step needs a block, as an empty tag gets one.
	if (token.type === "step_close" && hasOnlyChoices(tokens, id))
		return [{ type: "paragraph_open", tag: "p" }, { type: "paragraph_close", tag: "p" }, token];
	if (token.type !== "step_open") return;
	const attrs = tokenAttrs(token);
	return { ...token, attrs: { ...attrs, id: attrs.id || stepId(tokens, id), choices: collectChoices(tokens, id) } };
};

export default scenarioTokensTransformer;
