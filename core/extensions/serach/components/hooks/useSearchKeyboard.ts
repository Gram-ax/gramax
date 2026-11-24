import type { SearchFocus } from "@ext/serach/components/hooks/useSearchResults";
import type { SearchState } from "@ext/serach/components/hooks/useSearchState";
import type { SearchSuggestions } from "@ext/serach/components/suggestions/useSearchSuggestions";
import { type KeyboardEvent, type RefObject, useCallback, useRef } from "react";

const ARROW_CODES = ["ArrowUp", "ArrowDown"];

export interface SearchKeyboard {
	inputRef: RefObject<HTMLInputElement>;
	onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * For the arrows the suggestions and the results are one list: the input, the suggestions, then the results.
 * `false` leaves the key to the results.
 */
const moveThroughSuggestions = (
	code: string,
	suggestions: SearchSuggestions,
	focus: SearchFocus,
	fromInput: boolean,
): boolean => {
	const { active, items } = suggestions;
	// A result under the pointer is not a place in the list: the arrows start from the input or the suggestion.
	if (focus.current && focus.keyboardRequest > 0) {
		if (code !== "ArrowUp" || !focus.isFirst) return false;
		focus.set(undefined);
		suggestions.highlight(items.length - 1);
		return true;
	}
	if (code === "ArrowUp") {
		focus.set(undefined);
		suggestions.highlight(Math.max(active - 1, -1));
		return true;
	}
	if (code === "ArrowDown") {
		focus.set(undefined);
		if (active < items.length - 1) suggestions.highlight(active + 1);
		else if (focus.focusFirst()) suggestions.highlight(-1);
		return true;
	}
	if (code === "Enter" && fromInput && active >= 0) {
		suggestions.pick();
		return true;
	}
	return false;
};

/**
 * The dialog reads list navigation in one place, so a click on a filter dropdown does not
 * leave the arrow keys stranded on whatever took DOM focus: the first arrow hands focus
 * back to the query input and moves the result focus with it. Keys another handler already
 * claimed are left alone, and outside the input only the arrows are taken — Enter still
 * belongs to the button or menu item the user is standing on.
 */
export const useSearchKeyboard = (state: SearchState): SearchKeyboard => {
	const inputRef = useRef<HTMLInputElement>(null);
	const focus = state.aiEnabled === false ? state.focus : undefined;

	const suggestions = state.suggestions;

	const onKeyDown = useCallback(
		(event: KeyboardEvent<HTMLElement>) => {
			if (!focus || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;

			const fromInput = event.target === inputRef.current;
			if (suggestions?.open && moveThroughSuggestions(event.code, suggestions, focus, fromInput)) {
				event.preventDefault();
				if (!fromInput) inputRef.current?.focus();
				return;
			}
			if (!fromInput && !ARROW_CODES.includes(event.code)) return;
			if (!focus.handleKeyDown(event)) return;

			event.preventDefault();
			if (!fromInput) inputRef.current?.focus();
		},
		[focus, suggestions],
	);

	return { inputRef, onKeyDown };
};
