/** Asks the scenario that holds `target` to open the step it is in; the scenario then scrolls to `target`. */
export const OPEN_STEP_EVENT = "scenario-open-step";

export interface OpenStepDetail {
	stepId: string;
	target: HTMLElement;
}

/**
 * A search hit in a hidden step opens that step, as a hit in an inactive tab opens the tab; a step of a scenario
 * inside a hidden step opens the outer step too.
 */
export const scenarioSearchHighlighter = (foundEl: HTMLElement) => {
	for (let step = foundEl.closest<HTMLElement>(".scenario-step"); step; ) {
		const stepId = step.dataset.stepId;
		if (stepId && step.classList.contains("hidden"))
			step.dispatchEvent(
				new CustomEvent<OpenStepDetail>(OPEN_STEP_EVENT, {
					bubbles: true,
					detail: { stepId, target: foundEl },
				}),
			);
		step = step.parentElement?.closest<HTMLElement>(".scenario-step");
	}
};
