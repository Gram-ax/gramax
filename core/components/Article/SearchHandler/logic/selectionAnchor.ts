import { type ArticleText, collectArticleText, SKIPPED_SELECTOR } from "./articleText";

export interface TextQuote {
	text: string;
	before: string;
	after: string;
}

const MIN_QUOTE_LENGTH = 3;
const MAX_QUOTE_LENGTH = 1000;
const SURROUNDING_LENGTH = 32;

type SelectionVerdict = "fits" | "short" | "long";

export const judgeSelection = (range: Range): SelectionVerdict => {
	const fragment = range.cloneContents();
	for (const skipped of fragment.querySelectorAll(SKIPPED_SELECTOR)) skipped.remove();
	const length = fragment.textContent.trim().length;
	if (length < MIN_QUOTE_LENGTH) return "short";
	return length > MAX_QUOTE_LENGTH ? "long" : "fits";
};

const locate = ({ text, nodes, starts }: ArticleText, container: Node, offset: number): number => {
	const index = nodes.indexOf(container as Text);
	if (index !== -1) return starts[index] + Math.min(offset, nodes[index].length);

	const boundary = document.createRange();
	boundary.setStart(container, offset);
	boundary.collapse(true);
	const next = nodes.findIndex((node) => boundary.comparePoint(node, 0) >= 0);
	return next === -1 ? text.length : starts[next];
};

const isHighSurrogate = (char: string | undefined) => !!char && char >= "\ud800" && char <= "\udbff";
const isLowSurrogate = (char: string | undefined) => !!char && char >= "\udc00" && char <= "\udfff";

/** A cut through a pair of surrogates leaves half a letter, which a JSON column of the database does not take. */
const wholeLetters = (part: string) => part.replace(/^[\udc00-\udfff]/, "").replace(/[\ud800-\udbff]$/, "");

/** `minLength` is for an article's anchor, which must find its place again; a reply quotes any fragment it answers. */
export const buildSelectionQuote = (
	article: HTMLElement,
	range: Range,
	minLength = MIN_QUOTE_LENGTH,
): TextQuote | null => {
	if (!article.contains(range.commonAncestorContainer)) return null;

	const articleText = collectArticleText(article);
	const { text } = articleText;
	let start = locate(articleText, range.startContainer, range.startOffset);
	let end = locate(articleText, range.endContainer, range.endOffset);
	while (start < end && /\s/.test(text[start])) start++;
	while (end > start && /\s/.test(text[end - 1])) end--;
	if (isLowSurrogate(text[start]) && isHighSurrogate(text[start - 1])) start--;
	if (isHighSurrogate(text[end - 1]) && isLowSurrogate(text[end])) end++;

	const quote = text.slice(start, end);
	if (quote.length < minLength || quote.length > MAX_QUOTE_LENGTH) return null;

	return {
		text: quote,
		before: wholeLetters(text.slice(Math.max(0, start - SURROUNDING_LENGTH), start)),
		after: wholeLetters(text.slice(end, end + SURROUNDING_LENGTH)),
	};
};
