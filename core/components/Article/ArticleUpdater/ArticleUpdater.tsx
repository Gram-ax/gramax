import type { ClientItemRef } from "@core/SitePresenter/SitePresenter";
import type { EditArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useItemLinksStore } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import isSameItemRef from "@core-ui/utils/isSameItemRef";
import { useCallback, useEffect, useRef } from "react";
import ArticleUpdaterService, { type ArticleUpdate, type ArticleUpdateOptions } from "./ArticleUpdaterService";
import beginContentUpdate from "./beginContentUpdate";

const ArticleUpdater = ({ children }: { children: JSX.Element }) => {
	const { isTauri } = usePlatform();
	const resourceService = ResourceService.value;
	const isReadOnly = PageDataContextService.value.conf.isReadOnly;

	const updateArticleProps = useArticlePropsStore((state) => state.update);
	const articleOnScreen = useRef<ClientItemRef>(null);
	articleOnScreen.current = useArticlePropsStore((state) => state.data.ref);
	const setItemLinks = useItemLinksStore((state) => state.setItemLinks);
	const beginUpdate = useCallback(
		(options: ArticleUpdateOptions): ArticleUpdate => {
			const content = beginContentUpdate(options);
			return {
				isStale: (newData: EditArticlePageData) =>
					typeof newData.content === "string" && content.isStale(newData.content),
				apply: (newData: EditArticlePageData) => {
					if (!newData || typeof newData.content !== "string") return;
					updateArticleProps({ ...newData.articleProps });
					if (newData.itemLinks) setItemLinks(newData.itemLinks);
					resourceService.clear();
					content.apply(newData.content);
				},
			};
		},
		[updateArticleProps, setItemLinks],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: it's ok
	useEffect(() => {
		ArticleUpdaterService.bindUpdate(beginUpdate, (ref) => isSameItemRef(ref, articleOnScreen.current));
	}, []);

	if (isReadOnly || !isTauri) return children;

	return children;
};

export default ArticleUpdater;
