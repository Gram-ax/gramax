import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useArticleTocStore } from "@ext/navigation/article/logic/ArticleTocStore";
import { GroupHeader } from "@ext/navigation/article/render/GroupHeader";
import TocScrollspy from "@ext/navigation/article/render/TocScrollspy";
import { TocList } from "@ext/navigation/article/render/TocTree";
import { Icon } from "@ui-kit/Icon";
import { Skeleton } from "@ui-kit/Skeleton";

const SKELETON_ROW_WIDTHS = ["w-3/4", "w-1/2", "w-2/3"];

const TocGroupHeader = () => (
	<GroupHeader className="flex items-center gap-2 opacity-70 uppercase">
		<Icon className="size-4" icon="list-content" />
		<span>{t("in-article")}</span>
	</GroupHeader>
);

const TocSkeleton = ({ className }: { className?: string }) => (
	<div className={cn("flex flex-col", className)} data-testid="table-of-contents-skeleton">
		{SKELETON_ROW_WIDTHS.map((width) => (
			<div className="flex h-7 items-center" key={width}>
				<Skeleton className={cn("h-3 rounded-md", width)} />
			</div>
		))}
	</div>
);

const TableOfContents = ({ className }: { className?: string }) => {
	const items = useArticleTocStore((state) => state.items);
	const articleElement = ArticleRefService.value;

	if (items?.length === 0 || !ArticleViewService.isDefaultView) return null;

	return (
		<div className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]" data-share-height>
			<TocGroupHeader />
			{items === null ? (
				<TocSkeleton className={className} />
			) : (
				<TocScrollspy className={className} ref={articleElement}>
					<TocList items={items} level={0} />
				</TocScrollspy>
			)}
		</div>
	);
};

export default TableOfContents;
