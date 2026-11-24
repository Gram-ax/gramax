import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";

/** Steps by id; when markdown repeats an id, the first step keeps it, as a choice can only lead to one of them. */
export const getStepsById = (steps: StepAttrs[]): Map<string, StepAttrs> => {
	const byId = new Map<string, StepAttrs>();
	for (const step of steps) if (step.id && !byId.has(step.id)) byId.set(step.id, step);
	return byId;
};

export const getFirstStep = (steps: StepAttrs[]): StepAttrs | undefined => steps[0];

/** Ids of the steps a reader can reach from the first step by following choices. */
export const getReachableStepIds = (steps: StepAttrs[]): Set<string> => {
	const byId = getStepsById(steps);
	const reached = new Set<string>();
	const first = getFirstStep(steps);
	if (!first?.id) return reached;
	const queue = [first.id];
	reached.add(first.id);
	while (queue.length) {
		const step = byId.get(queue.shift());
		for (const choice of step?.choices ?? []) {
			if (!choice.to || !byId.has(choice.to) || reached.has(choice.to)) continue;
			reached.add(choice.to);
			queue.push(choice.to);
		}
	}
	return reached;
};

/**
 * The order of steps on paper: every step stands below the steps that lead to it, so a reader following the choices
 * only reads down. A choice back to an earlier step (a loop) is not a dependency. Among siblings the order of
 * choices decides. Steps nobody can reach follow in the order of the document.
 */
export const getPrintOrder = (steps: StepAttrs[]): StepAttrs[] => {
	const byId = getStepsById(steps);
	const visiting = new Set<string>();
	const done = new Set<string>();
	const postOrder: StepAttrs[] = [];

	const visit = (step: StepAttrs) => {
		visiting.add(step.id);
		for (const choice of [...step.choices].reverse()) {
			const target = byId.get(choice.to);
			if (!target || visiting.has(target.id) || done.has(target.id)) continue;
			visit(target);
		}
		visiting.delete(step.id);
		done.add(step.id);
		postOrder.push(step);
	};

	const first = getFirstStep(steps);
	if (first && byId.get(first.id) === first) visit(first);
	const ordered = postOrder.reverse();
	const placed = new Set(ordered);
	return [...ordered, ...steps.filter((step) => !placed.has(step))];
};
