import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { ReviewEmptyState } from "@ext/review/components/ReviewEmptyState";
import { ReviewItemSearcher } from "@ext/review/components/ReviewItemSearcher";
import { ReviewItemsList } from "@ext/review/components/ReviewItemsList";
import { ReviewScopeTabs } from "@ext/review/components/ReviewScopeTabs";
import { useReviewList } from "@ext/review/logic/hooks/useReviewList";
import { useScopedItems } from "@ext/review/logic/hooks/useScopedItems";
import { useReviewStore } from "@ext/review/logic/store/ReviewStore";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import type { RefObject } from "react";

export const ReviewList = ({ panelRef }: { panelRef: RefObject<HTMLDivElement> }) => {
	const articlePathname = useArticlePropsStore((state) => state.data?.pathname);
	const currentScope = useReviewStore((s) => s.currentScope);

	const { isLoading: isCatalogLoading } = useReviewList(undefined, "catalog");
	const { isLoading: isArticleLoading } = useReviewList(articlePathname, "article");

	const scopedCatalogData = useScopedItems("catalog");
	const scopedArticleData = useScopedItems("article");

	const data = currentScope === "catalog" ? scopedCatalogData : scopedArticleData;
	const isLoading = isCatalogLoading || isArticleLoading;

	return (
		<ComponentVariantProvider variant="glass">
			<div className="flex min-h-0 flex-1 flex-col overflow-hidden" ref={panelRef}>
				<div
					className="editor-mode-menu flex flex-col overflow-hidden min-h-0 flex-1"
					data-testid="editor-mode-menu"
				>
					<div className="flex flex-col overflow-hidden min-h-0 flex-1">
						<ReviewScopeTabs
							articleCount={scopedArticleData.count}
							catalogCount={scopedCatalogData.count}
						/>
						<ReviewItemSearcher />
						{isLoading || data.count > 0 ? (
							<ReviewItemsList data={data} isLoading={isLoading} />
						) : (
							<ReviewEmptyState catalogCount={scopedCatalogData.count} />
						)}
					</div>
				</div>
			</div>
		</ComponentVariantProvider>
	);
};
