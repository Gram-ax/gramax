import ArticleExtensions from "@components/Article/ArticleExtensions";
import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import FetchService from "@core-ui/ApiServices/FetchService";
import useWatch from "@core-ui/hooks/useWatch";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BaseArticleBreadcrumb, {
	type BaseArticleBreadcrumbConfig,
} from "@ext/articleProvider/components/BaseArticleBreadcrumb";
import CustomArticleEditor from "@ext/articleProvider/components/CustomArticleEditor";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import type { ToolbarMenuProps } from "@ext/markdown/core/edit/components/Menu/Menus/Toolbar";
import type { GetExtensionsPropsOptions } from "@ext/markdown/core/edit/logic/getExtensions";
import getArticleWithTitle from "@ext/markdown/elements/article/edit/logic/getArticleWithTitle";
import type { Extensions, JSONContent } from "@tiptap/react";
import { useCallback, useState } from "react";

interface BaseArticleViewProps {
	providerType: ArticleProviderType;
	item: ProviderItemProps;
	breadcrumb: BaseArticleBreadcrumbConfig;
	onUpdate: (id: string, content: JSONContent, title: string) => void;
	onCloseClick: () => void;
	extensions?: Extensions;
	extensionsOptions?: GetExtensionsPropsOptions;
	menuOptions?: ToolbarMenuProps;
}

const ProviderArticleView = (props: BaseArticleViewProps) => {
	const {
		providerType,
		item,
		breadcrumb,
		onUpdate,
		onCloseClick,
		extensions = [],
		extensionsOptions,
		menuOptions,
	} = props;
	const [content, setContent] = useState<JSONContent>(null);
	const [isLoading, setIsLoading] = useState(true);
	const getApiUrlCreator = useGetApiUrlCreator();

	const fetchContent = useCallback(async () => {
		const apiUrlCreator = getApiUrlCreator();
		setIsLoading(true);
		const res = await FetchService.fetch(apiUrlCreator.getTreeInGramaxDir(item.id, providerType));
		if (!res.ok) return setIsLoading(false);

		const json = await res.json();
		const article = getArticleWithTitle(item.title, json);
		setContent(article);
		setIsLoading(false);
	}, [item, providerType, getApiUrlCreator]);

	useWatch(() => {
		void fetchContent();
	}, [item.id]);

	return (
		<section aria-label={item.title} className="flex flex-col h-full">
			<div className="flex gap-1 flex-row h-full [&>div:first-of-type]:w-full">
				<div>
					{isLoading ? (
						<SpinnerLoader />
					) : (
						<>
							<BaseArticleBreadcrumb breadcrumb={breadcrumb} onCloseClick={onCloseClick} />
							<CustomArticleEditor
								content={content}
								diffPath={item.hasConflict ? undefined : item.path}
								extensions={extensions}
								extensionsOptions={extensionsOptions}
								id={item.id}
								menuOptions={menuOptions}
								onUpdate={onUpdate}
								providerType={providerType}
								title={item.title}
							/>
						</>
					)}
				</div>
			</div>
			<ArticleExtensions />
		</section>
	);
};

export default ProviderArticleView;
