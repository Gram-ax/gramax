import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Collapsible, CollapsibleContent } from "@ui-kit/Collapsible";
import { MenuItem, MenuItemIcon } from "@ui-kit/MenuItem";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useRef } from "react";
import type { SearchSuggestions } from "./useSearchSuggestions";

export const SUGGESTIONS_LIST_ID = "search-suggestions";
export const suggestionId = (index: number) => `${SUGGESTIONS_LIST_ID}-${index}`;

export interface SearchSuggestionsListProps {
	suggestions: SearchSuggestions;
}

/** Under the field, above the results, which it moves down rather than covers; the typed beginning is bold. */
export const SearchSuggestionsList = (props: SearchSuggestionsListProps) => {
	const { suggestions } = props;
	// Collapsing measures the content when it starts: the last shown items keep their height for it.
	const shown = useRef(suggestions);
	if (suggestions.open) shown.current = suggestions;
	const { items, active, typed, pick } = shown.current;

	return (
		<Collapsible open={suggestions.open}>
			<CollapsibleContent>
				<div
					aria-label={t("search.suggestions")}
					className="px-2 pb-2"
					data-qa="search-suggestions"
					id={SUGGESTIONS_LIST_ID}
					role="listbox"
				>
					{items.map((item, index) => (
						<MenuItem
							aria-selected={index === active}
							className={cn("font-normal", index === active && "bg-secondary-bg-hover")}
							id={suggestionId(index)}
							key={item}
							onClick={() => pick(index)}
							// Keeps the focus in the field: the list is picked with the mouse, the query stays where it is.
							onMouseDown={(event) => event.preventDefault()}
							role="option"
							tabIndex={-1}
						>
							<MenuItemIcon icon="search" />
							<TextOverflowTooltip>
								<b className="font-semibold text-primary-fg">{item.slice(0, typed.length)}</b>
								{item.slice(typed.length)}
							</TextOverflowTooltip>
						</MenuItem>
					))}
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
};
