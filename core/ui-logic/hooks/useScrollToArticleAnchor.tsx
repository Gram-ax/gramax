import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import safeDecode from "@core/utils/safeDecode";
import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import holdArticleAnchor from "@core-ui/hooks/holdArticleAnchor";
import useLocationHash from "@core-ui/hooks/useLocationHash";
import { useCallback, useEffect, useRef } from "react";

const useScrollToArticleAnchor = (data: ArticlePageData) => {
	const Data = useRef<ArticlePageData>();
	const articleRef = ArticleRefService.value;
	const hold = useRef<() => void>(null);
	const hash = useLocationHash();

	const holdAnchor = useCallback((anchorId: string) => {
		hold.current?.();
		hold.current = holdArticleAnchor(articleRef.current, safeDecode(anchorId));
	}, []);

	useEffect(() => {
		const onClick = (event: MouseEvent) => {
			const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
			if (!(link instanceof HTMLAnchorElement) || !articleRef.current) return;
			if (!link.hash || link.hash !== window.location.hash || link.pathname !== window.location.pathname) return;
			holdAnchor(link.hash.substring(1));
		};

		document.addEventListener("click", onClick);
		return () => document.removeEventListener("click", onClick);
	}, [holdAnchor]);

	useEffect(() => {
		if (data === Data.current) return;
		if (!articleRef.current) return;

		const anchorId = hash.substring(1);
		if (!anchorId) return;

		Data.current = data;
		holdAnchor(anchorId);

		return () => {
			Data.current = null;
			hold.current?.();
			hold.current = null;
		};
	}, [data, hash, holdAnchor]);
};

export default useScrollToArticleAnchor;
