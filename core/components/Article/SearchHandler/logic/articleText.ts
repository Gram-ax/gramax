export interface ArticleText {
	text: string;
	nodes: Text[];
	starts: number[];
}

export const ARTICLE_SELECTOR = ".article-body article";
// The editor draws the article as the outermost ProseMirror of the article parent, without an `<article>`.
const EDITED_ARTICLE_SELECTOR = "[data-article-parent] .ProseMirror";

export const findArticleRoot = (): HTMLElement | null =>
	document.querySelector<HTMLElement>(ARTICLE_SELECTOR) ??
	document.querySelector<HTMLElement>(EDITED_ARTICLE_SELECTOR);

// `localName`, not `tagName`: the elements of an inline SVG keep their case, and a diagram brings its own style.
const SKIPPED_PARENTS = new Set(["script", "style", "noscript"]);
export const SKIPPED_SELECTOR = [...SKIPPED_PARENTS].join(", ");

export const collectArticleText = (root: HTMLElement): ArticleText => {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
		acceptNode: (node) =>
			SKIPPED_PARENTS.has((node as Text).parentElement?.localName ?? "")
				? NodeFilter.FILTER_REJECT
				: NodeFilter.FILTER_ACCEPT,
	});

	const nodes: Text[] = [];
	const starts: number[] = [];
	let text = "";
	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		starts.push(text.length);
		text += node.data;
		nodes.push(node);
	}
	return { text, nodes, starts };
};
