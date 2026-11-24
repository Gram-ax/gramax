/**
 * Focus inside an iframe scrolls the parent page to it, so dialogs focusing on mount jerk the Docs page.
 * Only the Docs canvas is patched; a standalone story keeps the scroll-to-focus.
 */

let cached: boolean | null = null;

const isDocsCanvas = (): boolean => {
	if (cached !== null) return cached;
	try {
		// `#storybook-docs` is always in the preview markup; it is only empty on a story page.
		const docs = window.parent !== window && window.parent.document.getElementById("storybook-docs");
		cached = Boolean(docs && docs.children.length > 0);
	} catch {
		// A cross-origin parent is not our Docs page.
		cached = false;
	}
	return cached;
};

export const preventDocsFocusScroll = () => {
	const focus = HTMLElement.prototype.focus;

	HTMLElement.prototype.focus = function patchedFocus(this: HTMLElement, options?: FocusOptions) {
		// Checked on call, not at import: the canvas loads before the parent fills `#storybook-docs`.
		focus.call(this, isDocsCanvas() ? { ...options, preventScroll: true } : options);
	};
};

export default preventDocsFocusScroll;
