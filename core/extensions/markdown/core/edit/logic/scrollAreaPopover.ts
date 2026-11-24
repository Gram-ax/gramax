import type { Boundary, Options } from "@popperjs/core";
import type { Editor } from "@tiptap/core";

/** A popover is mounted outside the editor's scrolling body, but must respect its visible area. */
const getScrollAreaBoundary = (editor: Editor, boundary: HTMLElement | "viewport"): Boundary => {
	const clippingParents: HTMLElement[] = [];
	for (let parent = editor.view.dom.parentElement; parent && parent !== boundary; parent = parent.parentElement) {
		const style = getComputedStyle(parent);
		if (/(auto|scroll|hidden|clip)/.test(`${style.overflow} ${style.overflowX} ${style.overflowY}`))
			clippingParents.push(parent);
	}
	if (!clippingParents.length) return boundary === "viewport" ? "clippingParents" : boundary;
	return boundary === "viewport" ? clippingParents : [boundary, ...clippingParents];
};

/** Opt-in positioning for popovers of an editor embedded in a small scrollable card. */
export const getScrollAreaPopoverModifiers = (
	editor: Editor,
	outerBoundary: HTMLElement | "viewport",
): Options["modifiers"] => {
	const boundary = getScrollAreaBoundary(editor, outerBoundary);
	const padding = 8;
	return [
		{ name: "flip", options: { boundary, padding } },
		{ name: "preventOverflow", options: { boundary, padding, altAxis: true, tether: false } },
		{
			name: "visibleReference",
			enabled: true,
			phase: "beforeWrite",
			requires: ["hide"],
			fn({ state }) {
				state.styles.popper.visibility = state.modifiersData.hide.isReferenceHidden ? "hidden" : "visible";
				state.attributes.popper = {
					...state.attributes.popper,
					"data-reference-hidden": state.modifiersData.hide.isReferenceHidden ? "" : false,
				};
			},
		},
	];
};
