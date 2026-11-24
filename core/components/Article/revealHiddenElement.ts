import { noteFoundElementBeforeHighlightHandler } from "@ext/markdown/elements/note/render/component/Note";
import { scenarioSearchHighlighter } from "@ext/markdown/elements/scenario/render/logic/scenarioSearchHighlighter";
import { tabsSearchHighlighter } from "@ext/markdown/elements/tabs/render/logic/tabsSearchHighlighter";

type RevealHandler = (el: HTMLElement) => { additionalElementsToHighlight?: HTMLElement[] } | undefined;

// Blocks that can hide their content: an inactive tab, a collapsed note, a scenario step. A new hiding block adds its handler here.
const revealHandlers: RevealHandler[] = [
	tabsSearchHighlighter as RevealHandler,
	noteFoundElementBeforeHighlightHandler as RevealHandler,
	scenarioSearchHighlighter as RevealHandler,
];

/**
 * Opens every block that hides `el` and returns the elements worth highlighting along with it (the tab title).
 * The blocks lay out after this tick: measure `el` in the next frame.
 */
export const revealHiddenElement = (el: HTMLElement): HTMLElement[] => {
	const additionalElementsToHighlight: HTMLElement[] = [];
	for (const handler of revealHandlers) {
		const handleResult = handler(el);
		if (handleResult?.additionalElementsToHighlight)
			additionalElementsToHighlight.push(...handleResult.additionalElementsToHighlight);
	}
	return additionalElementsToHighlight;
};
