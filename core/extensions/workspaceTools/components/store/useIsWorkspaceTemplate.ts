import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { GROUP_FOLDER, TOOLS_FOLDER } from "../../model/constants";

export const useIsWorkspaceTemplate = (): boolean => {
	const isToolsCatalog = useCatalogPropsStore((store) => store.data?.basePath === TOOLS_FOLDER);
	const catalogName = useCatalogPropsStore((store) => store.data?.name);
	const logicPath = useArticlePropsStore((store) => store.data?.logicPath);
	return isToolsCatalog && !!logicPath?.startsWith(`${catalogName}/${GROUP_FOLDER.template}/`);
};
