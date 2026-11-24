import { ARTICLE_LOADING_SELECTOR } from "@core-ui/ContextServices/views/articleView/ArticleLoadingView";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useArticleTocStore } from "@ext/navigation/article/logic/ArticleTocStore";
import scanTocItems, { TOC_ITEMS_ATTRIBUTE } from "@ext/navigation/article/logic/scanTocItems";
import { type RefObject, useLayoutEffect } from "react";

const OBSERVER_OPTIONS: MutationObserverInit = {
	childList: true,
	subtree: true,
	characterData: true,
	attributes: true,
	attributeFilter: ["data-active-tab", TOC_ITEMS_ATTRIBUTE, "id"],
};

const useArticleTocScan = (articleRef: RefObject<HTMLElement>): void => {
	const articlePath = useArticlePropsStore((state) => state.data.ref.path);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new article starts a new scan
	useLayoutEffect(() => {
		const { setItems } = useArticleTocStore.getState();
		setItems(null);

		const article = articleRef.current;
		if (!article) return;

		let frame = 0;
		const scan = () => {
			frame = 0;
			if (article.querySelector(ARTICLE_LOADING_SELECTOR)) return;
			const items = scanTocItems(article);
			if (JSON.stringify(items) === JSON.stringify(useArticleTocStore.getState().items)) return;
			setItems(items);
		};
		const scheduleScan = () => {
			if (!frame) frame = requestAnimationFrame(scan);
		};

		scan();
		const observer = new MutationObserver(scheduleScan);
		observer.observe(article, OBSERVER_OPTIONS);

		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	}, [articleRef, articlePath]);
};

export default useArticleTocScan;
