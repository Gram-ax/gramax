import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FetchSearchSuggestions } from "./fetchSearchSuggestions";

export interface SearchSuggestions {
	/** The queries to show, the most searched first. */
	items: string[];
	open: boolean;
	/** Index of the highlighted suggestion; `-1` when none. */
	active: number;
	/** What was typed, to show the rest of each suggestion after it. */
	typed: string;
	/** Highlights the suggestion `index`; `-1` leaves none highlighted. */
	highlight: (index: number) => void;
	/** Takes the suggestion `index`, or the highlighted one. */
	pick: (index?: number) => void;
	/** Closes the list and drops an answer still on its way. */
	dismiss: () => void;
}

export interface UseSearchSuggestionsArgs {
	/** The dialog is open on a portal, in the plain search. */
	enabled: boolean;
	/** What is typed now. */
	query: string;
	/** What has been typed once the typing paused: the suggestions are asked for it. */
	settled: string;
	fetchSuggestions: FetchSearchSuggestions | null;
	onPick: (query: string) => void;
}

const key = (text: string) => text.trim().toLowerCase();

export const useSearchSuggestions = (args: UseSearchSuggestionsArgs): SearchSuggestions => {
	const { enabled, query, settled, fetchSuggestions, onPick } = args;
	const [answer, setAnswer] = useState<{ for: string; items: string[] }>({ for: "", items: [] });
	const [active, setActive] = useState(-1);
	// The text for which the user closed the list or took a suggestion: typing on brings the list back.
	const [dismissedFor, setDismissedForState] = useState<string | null>(null);
	// The request effect reads it without running again when it changes: closing the list asks for nothing.
	const dismissedForRef = useRef<string | null>(null);
	const setDismissedFor = useCallback((text: string) => {
		dismissedForRef.current = text;
		setDismissedForState(text);
	}, []);
	const controller = useRef<AbortController | null>(null);

	const abort = useCallback(() => {
		controller.current?.abort();
		controller.current = null;
	}, []);

	// A closed dialog forgets what was dismissed: the next time it opens, the same text gets its suggestions again.
	useEffect(() => {
		if (enabled) return;
		dismissedForRef.current = null;
		setDismissedForState(null);
		setActive(-1);
	}, [enabled]);

	useEffect(() => {
		abort();
		const text = key(settled);
		if (!enabled || !fetchSuggestions || !text || text === dismissedForRef.current) {
			setAnswer({ for: "", items: [] });
			return;
		}
		const own = new AbortController();
		controller.current = own;
		void fetchSuggestions(settled.trim(), own.signal).then((items) => {
			if (own.signal.aborted) return;
			setAnswer({ for: text, items });
			setActive(-1);
		});
		return abort;
	}, [enabled, settled, fetchSuggestions, abort]);

	// Typing on narrows the answer that came for the shorter text without waiting for a new one.
	const typed = key(query);
	const items = useMemo(
		() =>
			typed && typed !== dismissedFor
				? answer.items.filter((item) => item.startsWith(typed) && item !== typed)
				: [],
		[answer.items, typed, dismissedFor],
	);
	const open = enabled && items.length > 0;

	const dismiss = useCallback(() => {
		abort();
		setDismissedFor(key(query));
		setAnswer({ for: "", items: [] });
		setActive(-1);
	}, [abort, query, setDismissedFor]);

	const pick = useCallback(
		(index = active) => {
			if (index < 0) return;
			const item = items[index];
			if (item === undefined) return;
			abort();
			setDismissedFor(key(item));
			setAnswer({ for: "", items: [] });
			setActive(-1);
			onPick(item);
		},
		[active, items, abort, onPick, setDismissedFor],
	);

	// Typing on can leave fewer suggestions than the highlight index.
	const highlighted = open && active < items.length ? active : -1;

	return { items, open, active: highlighted, typed, highlight: setActive, pick, dismiss };
};
