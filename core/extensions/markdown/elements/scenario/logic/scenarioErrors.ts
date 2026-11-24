import { getReachableStepIds, getStepsById } from "@ext/markdown/elements/scenario/logic/scenarioGraph";
import { sameTitle } from "@ext/markdown/elements/scenario/logic/stepId";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";

export type ScenarioErrorCode =
	| "choice-without-target"
	| "choice-unknown-target"
	| "unreachable-step"
	| "duplicate-title"
	| "empty-title"
	| "empty-choice-text"
	| "duplicate-id";

export interface ScenarioError {
	code: ScenarioErrorCode;
	stepIndex: number;
	choiceIndex?: number;
}

/** Everything that makes a scenario impossible to read or to follow. The editor, the map and the catalog check share it. */
const getScenarioErrors = (steps: StepAttrs[]): ScenarioError[] => {
	const errors: ScenarioError[] = [];
	const byId = getStepsById(steps);
	const reachable = getReachableStepIds(steps);
	const seenIds = new Set<string>();

	steps.forEach((step, stepIndex) => {
		if (!step.title.trim()) errors.push({ code: "empty-title", stepIndex });
		else if (steps.some((other, otherIndex) => otherIndex < stepIndex && sameTitle(other.title, step.title)))
			errors.push({ code: "duplicate-title", stepIndex });

		if (step.id && seenIds.has(step.id)) errors.push({ code: "duplicate-id", stepIndex });
		if (step.id) seenIds.add(step.id);

		if (byId.get(step.id) === step && !reachable.has(step.id)) errors.push({ code: "unreachable-step", stepIndex });

		step.choices.forEach((choice, choiceIndex) => {
			if (!choice.text.trim()) errors.push({ code: "empty-choice-text", stepIndex, choiceIndex });
			if (!choice.to) errors.push({ code: "choice-without-target", stepIndex, choiceIndex });
			else if (!byId.has(choice.to)) errors.push({ code: "choice-unknown-target", stepIndex, choiceIndex });
		});
	});

	return errors;
};

export default getScenarioErrors;
