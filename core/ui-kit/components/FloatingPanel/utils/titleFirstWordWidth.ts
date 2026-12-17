/**
 * The room the title must keep: its first word. A longer title fades at its end and leaves the actions in the bar;
 * they fold into «…» only once even the first word would be cut.
 */
export const titleFirstWordWidth = (title: Element | null | undefined): number => {
	const walker = title && document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
	let text = walker?.nextNode() as Text | null;
	while (text && !text.data.trim()) text = walker.nextNode() as Text | null;
	if (!text) return 0;
	const start = text.data.search(/\S/);
	const end = text.data.slice(start).search(/\s/);
	const range = document.createRange();
	range.setStart(text, start);
	range.setEnd(text, end === -1 ? text.data.length : start + end);
	return Math.ceil(range.getBoundingClientRect().width);
};
