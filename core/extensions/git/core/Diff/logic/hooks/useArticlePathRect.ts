import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import diffColumnAxis from "@ext/git/core/Diff/logic/diffColumnAxis";
import { useEffect, useState } from "react";

export type ArticlePathRect = { left: number; top: number; height: number };

export type ArticleRectAnchor = "path" | "title";

const titleElement = (root: HTMLElement) => root.querySelector(".article-body .ProseMirror > *");

const anchorElement = (root: HTMLElement, anchor: ArticleRectAnchor): Element | null => {
	if (anchor === "title") return titleElement(root);
	const breadcrumb = root.querySelector(".article-breadcrumb");
	if (breadcrumb?.getBoundingClientRect().height) return breadcrumb;
	return titleElement(root);
};

const stripeOrigin = (root: HTMLElement): Element => {
	const container = root.querySelector<HTMLElement>("#article");
	if (!container) return root;
	return getComputedStyle(container).position === "static" ? (container.offsetParent ?? root) : container;
};

const useArticlePathRect = (enabled: boolean, anchor: ArticleRectAnchor = "path"): ArticlePathRect | null => {
	const [rect, setRect] = useState<ArticlePathRect | null>(null);
	const articleRef = ArticleRefService.value;

	useEffect(() => {
		if (!enabled) return setRect(null);
		const root = articleRef.current;
		if (!root) return;

		let frame = 0;
		let watched: Element | null = null;
		const observer = new ResizeObserver(() => remeasure());
		const measure = () => {
			const element = anchorElement(root, anchor);
			if (!element) return;
			// The root is a fixed-height scroller: a title wrapping to fewer lines resizes only itself.
			if (element !== watched) {
				if (watched) observer.unobserve(watched);
				observer.observe(element);
				watched = element;
			}

			// Every read before any write: the two boxes and the axis are taken together, then the state
			// goes out once.
			const anchorRect = element.getBoundingClientRect();
			const origin = stripeOrigin(root).getBoundingClientRect();
			const axis = diffColumnAxis(root.querySelector(".ProseMirror"));

			setRect({
				height: anchorRect.height,
				left: anchorRect.left - origin.left + axis - 1.5,
				top: anchorRect.top - origin.top,
			});
		};

		const remeasure = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(measure);
		};

		measure();
		// The left navigation opening, a window resize, the article growing: the stripe annotates the
		// title and stays where it was first measured without this.
		observer.observe(root);
		window.addEventListener("resize", remeasure);

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			window.removeEventListener("resize", remeasure);
		};
	}, [anchor, enabled]);

	return rect;
};

export default useArticlePathRect;
