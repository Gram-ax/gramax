import { getFirstStep, getStepsById } from "@ext/markdown/elements/scenario/logic/scenarioGraph";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";

/** A passed step and how the reader left it: by a choice, or by a jump from the map. */
export type HistoryEntry = { stepId: string; choice: number } | { stepId: string; jump: true };

export interface RunnerState {
	history: HistoryEntry[];
	current: string;
}

export const startRunner = (steps: StepAttrs[]): RunnerState => ({
	history: [],
	current: getFirstStep(steps)?.id ?? "",
});

/** Answer the step on view: it goes to the history with the answer, and the step the answer leads to opens. */
export const chooseAnswer = (state: RunnerState, steps: StepAttrs[], choiceIndex: number): RunnerState => {
	const byId = getStepsById(steps);
	const target = byId.get(state.current)?.choices[choiceIndex]?.to;
	if (!target || !byId.has(target)) return state;
	return { history: [...state.history, { stepId: state.current, choice: choiceIndex }], current: target };
};

/** Return to a passed step: it opens again, and everything passed after it leaves the history. */
export const returnTo = (state: RunnerState, position: number): RunnerState => {
	const entry = state.history[position];
	if (!entry) return state;
	return { history: state.history.slice(0, position), current: entry.stepId };
};

export const goBack = (state: RunnerState): RunnerState => returnTo(state, state.history.length - 1);

/**
 * Open any step. A step already passed is returned to, as a click on it in the history does; any other step is
 * reached by a jump that the history records instead of inventing answers the client never gave.
 */
export const jumpToStep = (state: RunnerState, steps: StepAttrs[], stepId: string): RunnerState => {
	if (stepId === state.current || !getStepsById(steps).has(stepId)) return state;
	let passed = -1;
	state.history.forEach((entry, index) => {
		if (entry.stepId === stepId) passed = index;
	});
	if (passed >= 0) return returnTo(state, passed);
	if (!state.current) return { history: [], current: stepId };
	return { history: [...state.history, { stepId: state.current, jump: true }], current: stepId };
};

/** Open a step with nothing passed, as a link to the step does. */
export const openStep = (steps: StepAttrs[], stepId: string): RunnerState =>
	getStepsById(steps).has(stepId) ? { history: [], current: stepId } : startRunner(steps);

/** Keep the runner on steps that still exist after an edit: cut the history at the first step that is gone. */
export const reconcileRunner = (state: RunnerState, steps: StepAttrs[]): RunnerState => {
	const byId = getStepsById(steps);
	const cut = state.history.findIndex((entry) => !byId.has(entry.stepId));
	if (cut < 0 && byId.has(state.current)) return state;
	const history = cut < 0 ? [...state.history] : state.history.slice(0, cut);
	if (byId.has(state.current)) return { history, current: state.current };
	const last = history.pop();
	return last ? { history, current: last.stepId } : startRunner(steps);
};

export const isJump = (entry: HistoryEntry): entry is { stepId: string; jump: true } => "jump" in entry;
