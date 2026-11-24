import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import { getConflictPopoverLayout } from "@ext/git/core/Diff/components/conflictPopoverLayout";
import { useLayoutEffect, useState } from "react";

/** The panel a stripe opens spans the article, whichever stripe of it was clicked. */
const useConflictPopoverLayout = (open: boolean, trigger: HTMLElement | null) => {
	const [layout, setLayout] = useState({ alignOffset: 0, width: 0 });
	const articleRef = ArticleRefService.value;

	// Before paint, and again once the stripe is attached: a line remounted already open (the server
	// wrote a decision and the article reloaded) renders before its node exists.
	useLayoutEffect(() => {
		if (!open || !trigger) return;
		const article = articleRef.current?.querySelector<HTMLElement>(".article-content") ?? articleRef.current;
		if (article) setLayout(getConflictPopoverLayout(article, trigger));
	}, [open, trigger]);

	return layout;
};

export default useConflictPopoverLayout;
