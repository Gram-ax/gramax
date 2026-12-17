import type { ArticleComponentProps } from "@components/Article/Article";
import { ArticleParent } from "@components/Article/ArticleRenderer";
import { highlightAllFragmentsInDocportalByUrl } from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import { useRouter } from "@core/Api/useRouter";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import ArticleMat from "@ext/markdown/core/edit/components/ArticleMat";
import getComponents from "@ext/markdown/core/render/components/getComponents/getComponents";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import Header from "@ext/markdown/elements/heading/render/components/Header";
import { cancelMaterialUsageHighlight } from "@ext/materialUsages/logic/highlightMaterialUsage";
import { memo, useEffect, useMemo } from "react";

export const ArticleReadRenderer = memo(({ data: { content } }: ArticleComponentProps<"read">) => {
	const articleProps = useArticlePropsStore((state) => state.data);
	const api = useApiUrlCreator();
	const router = useRouter();
	const isDocPortal = PageDataContextService.value.conf.isReadOnly;
	const workspacePath = WorkspaceService.current()?.path;
	const materialUsageQuery = router?.query?.materialUsage;
	useEffect(() => {
		if (!content) return;
		highlightAllFragmentsInDocportalByUrl(
			articleProps.ref.path,
			isDocPortal ? undefined : api,
			isDocPortal ? undefined : workspacePath,
			materialUsageQuery,
		);
		return cancelMaterialUsageHighlight;
	}, [api, articleProps.ref.path, content, isDocPortal, materialUsageQuery, workspacePath]);

	return (
		<ArticleParent>
			<>
				<Header className={"article-title"} dataQa={"article-title"} level={1}>
					{articleProps.title}
				</Header>
				{Renderer(content, { components: useMemo(getComponents, []) }, false)}
				<ArticleMat />
			</>
		</ArticleParent>
	);
});
