import type { TextQuote } from "@components/Article/SearchHandler/logic/selectionAnchor";
import { buildTextDirective, type TextFragmentQuery } from "@components/Article/SearchHandler/logic/textFragment";

// Blank surroundings say nothing about the place, the way a text directive leaves them out.
export const quoteQuery = ({ text, before, after }: TextQuote): TextFragmentQuery => ({
	start: text,
	prefix: before.trim() ? before : undefined,
	suffix: after.trim() ? after : undefined,
});

export const quoteLink = (quote: TextQuote): string => `#:~:${buildTextDirective(quoteQuery(quote))}`;
