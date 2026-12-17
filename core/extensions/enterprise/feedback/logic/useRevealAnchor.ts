import { revealTextFragment } from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import type { TextQuote } from "@components/Article/SearchHandler/logic/selectionAnchor";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { quoteQuery } from "@ext/enterprise/feedback/logic/quoteLink";
import { useCallback } from "react";

export const useRevealAnchor = () => {
	const articlePath = useArticlePropsStore((state) => state?.data?.ref.path);

	return useCallback((quote: TextQuote) => revealTextFragment(quoteQuery(quote), articlePath), [articlePath]);
};
