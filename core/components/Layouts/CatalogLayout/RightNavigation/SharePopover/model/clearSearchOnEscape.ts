import type { KeyboardEvent } from "react";

/** Escape clears a typed search before it closes the popover. */
export const clearSearchOnEscape = (event: KeyboardEvent<HTMLInputElement>, query: string, clear: () => void) => {
	if (event.key !== "Escape" || !query) return false;
	event.preventDefault();
	event.stopPropagation();
	clear();
	return true;
};
