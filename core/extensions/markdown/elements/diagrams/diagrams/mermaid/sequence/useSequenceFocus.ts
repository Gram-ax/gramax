import { type MouseEvent, type PointerEvent, useEffect, useRef } from "react";
import { type FocusPart, type FocusTarget, litParts } from "./sequenceFocus";

const PART = "[data-seq-part]";
const DIAGRAM = 'svg[data-gx-diagram="sequence"]';

const readPart = (element: Element): FocusPart => ({
	actor: element.getAttribute("data-seq-actor") ?? undefined,
	card: element.hasAttribute("data-seq-card"),
	from: element.getAttribute("data-seq-from") ?? undefined,
	to: element.getAttribute("data-seq-to") ?? undefined,
	actors: element.getAttribute("data-seq-actors")?.split(" "),
	step: element.hasAttribute("data-seq-step") ? Number(element.getAttribute("data-seq-step")) : undefined,
	steps: element.getAttribute("data-seq-steps")?.split(" ").map(Number),
});

// The drawing is a string of SVG: the focus lives in its attributes, so the SVG for print and Word never has it.
const showFocus = (svg: SVGSVGElement, target: FocusTarget | null) => {
	const parts = [...svg.querySelectorAll(PART)];
	if (!target) {
		svg.removeAttribute("data-seq-focus");
		for (const part of parts) part.removeAttribute("data-seq-lit");
		return;
	}
	const lit = litParts(parts.map(readPart), target);
	svg.setAttribute("data-seq-focus", "");
	parts.forEach((part, index) => part.toggleAttribute("data-seq-lit", lit[index]));
};

// The pointer has to rest on a participant or a message before the focus shows, so that passing over the drawing does
// not flash it; once something is lit, the next one under the pointer lights at once.
const HOVER_DELAY = 300;
const HOVER_RELEASE = 150;

const HOVERABLE = "[data-seq-card], [data-seq-from]";

const targetOf = (svg: SVGSVGElement, element: Element): FocusTarget =>
	element.hasAttribute("data-seq-card")
		? { actor: element.getAttribute("data-seq-actor") }
		: { message: [...svg.querySelectorAll(PART)].indexOf(element) };

interface Chosen {
	svg: SVGSVGElement;
	actor: string;
}

// The pointer over a participant keeps its exchange bright and dims the rest, over a message — its two ends;
// a click on a participant keeps its focus after the pointer leaves.
const useSequenceFocus = () => {
	const chosen = useRef<Chosen>(null);
	const hovered = useRef<SVGSVGElement>(null);
	const timer = useRef<ReturnType<typeof setTimeout>>(null);

	const later = (delay: number, run: () => void) => {
		clearTimeout(timer.current);
		timer.current = setTimeout(run, delay);
	};

	const restore = (svg: SVGSVGElement) =>
		showFocus(svg, chosen.current?.svg === svg ? { actor: chosen.current.actor } : null);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || !chosen.current) return;
			const { svg } = chosen.current;
			chosen.current = null;
			if (svg.isConnected && hovered.current !== svg) showFocus(svg, null);
		};
		// The toolbar of the selected block stops Escape on the window's capture phase; a listener there still hears it.
		window.addEventListener("keydown", onKeyDown, { capture: true });
		return () => {
			window.removeEventListener("keydown", onKeyDown, { capture: true });
			clearTimeout(timer.current);
		};
	}, []);

	const onClick = (event: MouseEvent) => {
		const target = event.target as Element;
		const svg = target.closest<SVGSVGElement>(DIAGRAM);
		if (!svg) return;
		const actor = target.closest("[data-seq-card]")?.getAttribute("data-seq-actor");
		const same = chosen.current?.svg === svg && chosen.current.actor === actor;
		chosen.current = actor && !same ? { svg, actor } : null;
		if (!actor) return restore(svg);
		clearTimeout(timer.current);
		hovered.current = svg;
		showFocus(svg, { actor });
	};

	const onPointerOver = (event: PointerEvent) => {
		const target = event.target as Element;
		const svg = target.closest<SVGSVGElement>(DIAGRAM);
		const part = target.closest(HOVERABLE);
		if (!svg || !part) return;
		const light = () => {
			hovered.current = svg;
			if (part.isConnected) showFocus(svg, targetOf(svg, part));
		};
		if (hovered.current === svg) {
			clearTimeout(timer.current);
			light();
		} else later(HOVER_DELAY, light);
	};

	const onPointerOut = (event: PointerEvent) => {
		const part = (event.target as Element).closest(HOVERABLE);
		if (!part || part.contains(event.relatedTarget as Node)) return;
		const svg = part.closest<SVGSVGElement>(DIAGRAM);
		if (!svg || hovered.current !== svg) {
			clearTimeout(timer.current);
			return;
		}
		later(HOVER_RELEASE, () => {
			hovered.current = null;
			if (svg.isConnected) restore(svg);
		});
	};

	return { onClick, onPointerOver, onPointerOut };
};

export default useSequenceFocus;
