import { ARTICLE_PARENT_SELECTOR } from "@components/Article/ArticleRenderer";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { tabsBlockKey, useArticleTabsStore } from "@ext/markdown/elements/tabs/logic/ArticleTabsStore";
import { type RefObject, useLayoutEffect, useState } from "react";

const TABS_SELECTOR = '[data-component="tabs"]';

const useAnnounceTabsBlock = () => {
	const bumpBlocksVersion = useArticleTabsStore((state) => state.bumpBlocksVersion);

	useLayoutEffect(() => {
		bumpBlocksVersion();
		return bumpBlocksVersion;
	}, [bumpBlocksVersion]);
};

const useTabsBlockKey = (rootRef: RefObject<HTMLElement>): string | null => {
	const articlePath = useArticlePropsStore((state) => state?.data?.ref?.path);
	const blocksVersion = useArticleTabsStore((state) => state.blocksVersion);
	const [key, setKey] = useState<string | null>(null);

	useAnnounceTabsBlock();

	// biome-ignore lint/correctness/useExhaustiveDependencies: another block mounting or unmounting moves this index
	useLayoutEffect(() => {
		const root = rootRef.current;
		const article = root?.closest(ARTICLE_PARENT_SELECTOR);
		const blockIdx = article ? Array.from(article.querySelectorAll(TABS_SELECTOR)).indexOf(root) : -1;
		setKey(!articlePath || blockIdx === -1 ? null : tabsBlockKey(articlePath, blockIdx));
	}, [rootRef, articlePath, blocksVersion]);

	return key;
};

export default useTabsBlockKey;
