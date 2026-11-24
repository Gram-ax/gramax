import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import ViewportIntersectionService from "@core-ui/ContextServices/ViewportIntersection";
import useGetArticleContextData from "@core-ui/ScopedContextWrapper/useGetArticleContextData";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { ArticlePropsStoreProvider } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import {
	CatalogStoreProvider,
	useCatalogPropsStore,
} from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { useEffect } from "react";

type ArticleContextWrapperProps = {
	articlePath: string;
	children: JSX.Element;
	loader?: JSX.Element;
	catalogName?: string;
	scope?: TreeReadScope;
	onLoadError?: () => void;
};

const ArticleContextWrapper = (props: ArticleContextWrapperProps) => {
	const { articlePath, children, loader = null, scope } = props;

	const catalogPropsStore = useCatalogPropsStore((state) => state.data);
	const catalogName = props.catalogName ?? catalogPropsStore?.name;

	const { articleProps, catalogProps, apiUrlCreator, isLoading, loadFailed } = useGetArticleContextData({
		articlePath,
		catalogName,
		scope,
	});

	useEffect(() => {
		if (loadFailed) props.onLoadError?.();
	}, [loadFailed, props.onLoadError]);

	if (isLoading) return loader;

	return (
		<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
			<ArticlePropsStoreProvider data={articleProps}>
				<CatalogStoreProvider data={catalogProps}>
					<ViewportIntersectionService.Provider>
						<ResourceService.Provider>{children}</ResourceService.Provider>
					</ViewportIntersectionService.Provider>
				</CatalogStoreProvider>
			</ArticlePropsStoreProvider>
		</ApiUrlCreatorStoreProvider>
	);
};

export default ArticleContextWrapper;
