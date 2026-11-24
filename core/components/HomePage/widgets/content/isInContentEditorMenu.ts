const EDITOR_MENU_SELECTOR =
	'#image-editor, .article-popover, .tooltip-article, [data-radix-popper-content-wrapper], [role="dialog"]';

/** Menus of the text block editor are portalled out of the card and its toolbar. */
export const isInContentEditorMenu = (target: EventTarget) =>
	target instanceof Element &&
	Boolean(
		target.closest(EDITOR_MENU_SELECTOR) || target.closest("[data-tippy-root]")?.querySelector(".tooltip-article"),
	);
