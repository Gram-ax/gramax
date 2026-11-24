import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import {
	OPEN_STEP_EVENT,
	type OpenStepDetail,
} from "@ext/markdown/elements/scenario/render/logic/scenarioSearchHighlighter";
import { type RefObject, useEffect, useRef } from "react";

/** A heading with the same id is what a link to it means; the table of contents leads there, not to the step. */
const isOtherAnchor = (id: string) =>
	[...document.querySelectorAll<HTMLElement>("[id]")].some(
		(element) => element.id === id && element.dataset.stepId === undefined,
	);

const hashId = () => {
	try {
		return decodeURIComponent(window.location.hash.slice(1));
	} catch {
		return window.location.hash.slice(1);
	}
};

// The step is shown on a later render, in the editor by its own node view, so the scroll waits for it to have a box.
const scrollWhenShown = (target: HTMLElement, framesLeft = 30) => {
	if (target.getClientRects().length) target.scrollIntoView({ block: "center" });
	else if (framesLeft) requestAnimationFrame(() => scrollWhenShown(target, framesLeft - 1));
};

/** A link to `article#step-id` and a search hit in a hidden step open the scenario on that step. */
const useStepAnchor = (rootRef: RefObject<HTMLElement>, steps: StepAttrs[], openStep: (stepId: string) => void) => {
	// The anchor is followed when the article opens and when it changes, not on every edit of the steps: an edit
	// that left the hash in the address would otherwise send the author back to that step.
	const latest = useRef({ steps, openStep });
	latest.current = { steps, openStep };

	useEffect(() => {
		if (typeof window === "undefined") return;
		const open = () => {
			const id = hashId();
			if (!id || !latest.current.steps.some((step) => step.id === id) || isOtherAnchor(id)) return;
			latest.current.openStep(id);
			requestAnimationFrame(() => rootRef.current?.scrollIntoView({ block: "start" }));
		};
		open();
		window.addEventListener("hashchange", open);
		return () => window.removeEventListener("hashchange", open);
	}, [rootRef]);

	useEffect(() => {
		const root = rootRef.current;
		if (!root) return;
		const onOpenStep = (event: Event) => {
			const { stepId, target } = (event as CustomEvent<OpenStepDetail>).detail;
			if (!steps.some((step) => step.id === stepId)) return;
			event.stopPropagation();
			openStep(stepId);
			scrollWhenShown(target);
		};
		root.addEventListener(OPEN_STEP_EVENT, onOpenStep);
		return () => root.removeEventListener(OPEN_STEP_EVENT, onOpenStep);
	}, [rootRef, steps, openStep]);
};

export default useStepAnchor;
