/** Ancestors searched for the edge a fade runs out at; past them the text keeps its own box. */
const MAX_DEPTH = 5;

const TRANSPARENT = /^transparent$|,\s*0\)$|\/\s*0\)$/;

const px = (value: string) => parseFloat(value) || 0;

/** A box that visibly ends: it clips, has a rule or rounded corners on its end side, or a ground of its own. */
const isSurface = (style: CSSStyleDeclaration) =>
	(style.overflowX || style.overflow || "visible") !== "visible" ||
	px(style.borderRightWidth) > 0 ||
	px(style.borderTopRightRadius) > 0 ||
	px(style.borderBottomRightRadius) > 0 ||
	(Boolean(style.backgroundColor) && !TRANSPARENT.test(style.backgroundColor));

const isInFlow = (element: Element) => {
	const { position } = getComputedStyle(element);
	return position !== "absolute" && position !== "fixed";
};

/** Where a box starts to show: padding with nothing painted on it is still room for the fade. */
const visibleStart = (box: Element, depth = 0): number => {
	const { left } = box.getBoundingClientRect();
	const style = getComputedStyle(box);
	const paints =
		px(style.borderLeftWidth) > 0 || (Boolean(style.backgroundColor) && !TRANSPARENT.test(style.backgroundColor));
	if (paints || box instanceof SVGElement || depth >= MAX_DEPTH) return left;
	const shown = [...box.children].filter((child) => child.getClientRects().length && isInFlow(child));
	if (!shown.length) return left + px(style.paddingLeft);
	return Math.min(...shown.map((child) => visibleStart(child, depth + 1)));
};

/**
 * How far past `right` the fade of `text` may run: to where the nearest box beside it in the row starts to show — a chevron, a button's icon —
 * or, with nothing beside it, to the edge of the surface it sits on. Reads layout only.
 */
export const measureFadeReach = (text: Element, right: number): number => {
	const { top, bottom } = text.getBoundingClientRect();
	let current = text;
	for (let depth = 0; depth < MAX_DEPTH; depth++) {
		const parent = current.parentElement;
		if (!parent) return 0;
		let neighbour = Number.POSITIVE_INFINITY;
		for (const sibling of parent.children) {
			if (sibling === current) continue;
			const box = sibling.getBoundingClientRect();
			const beside = box.left >= right - 0.5 && box.top < bottom && box.bottom > top;
			// Displayed counts, not size: a zero-width marker the row's hover buttons hang from ends the text too.
			if (beside && sibling.getClientRects().length && isInFlow(sibling))
				neighbour = Math.min(neighbour, visibleStart(sibling));
		}
		if (neighbour !== Number.POSITIVE_INFINITY) return Math.max(0, neighbour - right);
		const style = getComputedStyle(parent);
		if (isSurface(style)) {
			const edge = parent.getBoundingClientRect().right - px(style.borderRightWidth);
			return Math.max(0, edge - right);
		}
		current = parent;
	}
	return 0;
};

type OwnBox = { padding: number; margin: number; maxWidth: string };

/** The text's own end padding, margin and max width, before a reach was laid on top of them. */
export const readOwnBox = (text: Element): OwnBox => {
	const style = getComputedStyle(text);
	return {
		padding: px(style.paddingInlineEnd),
		margin: px(style.marginInlineEnd),
		maxWidth: style.maxWidth,
	};
};

/** Widens the text's box by `reach` into the space after it; the margin gives back what the padding takes. */
export const applyFadeReach = (text: HTMLElement, reach: number, own: OwnBox | undefined) => {
	if (!reach || !own) {
		text.removeAttribute("data-text-fade-reach");
		return;
	}
	text.style.setProperty("--text-fade-padding", `${own.padding + reach}px`);
	text.style.setProperty("--text-fade-margin", `${own.margin - reach}px`);
	text.style.setProperty(
		"--text-fade-max-width",
		own.maxWidth === "none" ? "none" : `calc(${own.maxWidth} + ${reach}px)`,
	);
	text.setAttribute("data-text-fade-reach", "");
};
