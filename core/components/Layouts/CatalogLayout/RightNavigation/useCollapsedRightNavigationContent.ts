import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useItemLinks } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import { useCatalogViewsAccess } from "@ext/catalog/views/logic/hooks/useCatalogViews";
import { useDiffMode } from "@ext/git/core/Diff/logic/hooks/useDiffMode";
import { useCurrentItemActions } from "@ext/item/useCurrentItemActions";
import { useArticleTocStore } from "@ext/navigation/article/logic/ArticleTocStore";
import { useArticlePropertiesSectionData } from "./sections/ArticlePropertiesSection";
import { useLinksSectionData } from "./sections/LinksSection";

export const useCollapsedRightNavigationContent = () => {
	const errorCode = useArticlePropsStore((state) => state.data?.errorCode);
	const hasTableOfContents = useArticleTocStore((state) => state.items === null || state.items.length > 0);
	const { canSeeCatalogViews } = useCatalogViewsAccess();
	const hasVersions = useCatalogPropsStore((state) => !!state.data?.resolvedVersions?.length);
	const { hasContent: hasProperties, ...properties } = useArticlePropertiesSectionData();
	const links = useLinksSectionData();
	const itemLinks = useItemLinks();
	const { isMarkdown: isMarkdownMode } = useDiffMode();
	const articleActions = useCurrentItemActions(itemLinks, !isMarkdownMode);

	const showTableOfContents = errorCode !== 500 && hasTableOfContents;
	const showProperties = errorCode !== 500 && hasProperties;

	return {
		showViews: canSeeCatalogViews,
		showTableOfContents,
		showVersions: hasVersions,
		showProperties,
		properties,
		links,
		articleActions,
		hasContent:
			canSeeCatalogViews ||
			showTableOfContents ||
			hasVersions ||
			showProperties ||
			links.hasContent ||
			articleActions.isMenuVisible,
	};
};

export type CollapsedRightNavigationContent = ReturnType<typeof useCollapsedRightNavigationContent>;
