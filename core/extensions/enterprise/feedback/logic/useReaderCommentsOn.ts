import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { isArticleCommentsOn } from "@ext/enterprise/feedback/logic/articleRating";

export const READER_COMMENTS_PANEL_ID = "reader-comments";

export const useReaderCommentsOn = (): boolean => {
	const enterprise = WorkspaceService.current()?.enterprise;
	const { resolvedVersion, portal } = useCatalogPropsStore(
		(state) => ({ resolvedVersion: state.data?.resolvedVersion, portal: state.data?.portal }),
		"shallow",
	);
	const { isDocportal } = usePlatform();
	return (
		!isDocportal &&
		isArticleCommentsOn({ gesUrl: enterprise?.gesUrl, modules: enterprise?.modules, resolvedVersion, portal })
	);
};
