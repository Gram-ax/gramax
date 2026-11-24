import t from "@ext/localization/locale/translate";
import { hasActiveFilters, useReviewStore } from "@ext/review/logic/store/ReviewStore";
import { Button } from "@ui-kit/Button";
import {
	PanelEmptyState,
	PanelEmptyStateDescription,
	PanelEmptyStateIcon,
	PanelEmptyStateTitle,
} from "@ui-kit/FloatingPanel";

interface ReviewEmptyStateProps {
	catalogCount: number;
}

export const ReviewEmptyState = ({ catalogCount }: ReviewEmptyStateProps) => {
	const { currentScope, setCurrentScope, isFiltered, resetFilters } = useReviewStore((s) => ({
		currentScope: s.currentScope,
		setCurrentScope: s.setCurrentScope,
		isFiltered: hasActiveFilters(s.filters) || Boolean(s.searchQuery),
		resetFilters: s.resetFilters,
	}));

	if (isFiltered) {
		return (
			<PanelEmptyState>
				<PanelEmptyStateIcon icon="filter" />
				<PanelEmptyStateTitle>{t("editor.modes.empty-state.filtered.title")}</PanelEmptyStateTitle>
				<PanelEmptyStateDescription className="max-w-64 whitespace-pre-line">
					{t("editor.modes.empty-state.filtered.description")}
				</PanelEmptyStateDescription>
				<Button className="mt-3" onClick={resetFilters} size="sm" variant="outline">
					{t("editor.modes.empty-state.filtered.reset")}
				</Button>
			</PanelEmptyState>
		);
	}

	const isArticle = currentScope === "article";

	return (
		<PanelEmptyState>
			<PanelEmptyStateIcon icon="comment" />
			<PanelEmptyStateTitle>
				{t(isArticle ? "editor.modes.empty-state.article" : "editor.modes.empty-state.catalog")}
			</PanelEmptyStateTitle>
			<PanelEmptyStateDescription className="max-w-64 whitespace-pre-line">
				{t("editor.modes.empty-state.description")}
			</PanelEmptyStateDescription>
			{isArticle && catalogCount > 0 && (
				<Button className="mt-3" onClick={() => setCurrentScope("catalog")} size="sm" variant="outline">
					{t("editor.modes.empty-state.show-catalog")}
				</Button>
			)}
		</PanelEmptyState>
	);
};
