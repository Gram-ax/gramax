import t from "@ext/localization/locale/translate";
import { ReviewAuthorsFilter } from "@ext/review/components/Filters/ReviewAuthorsFilter";
import { ReviewDateFilter } from "@ext/review/components/Filters/ReviewDateFilter";
import { ReviewMenu, ReviewMenuSection } from "@ext/review/components/Menu/ReviewMenu";
import { hasActiveFilters, useReviewStore } from "@ext/review/logic/store/ReviewStore";
import { Button } from "@ui-kit/Button";

export const ReviewFilters = () => {
	const { filters, setFilters } = useReviewStore((s) => ({
		filters: s.filters,
		setFilters: s.setFilters,
	}));

	return (
		<ReviewMenu
			className="w-72"
			hasIndicator={hasActiveFilters(filters)}
			headerAction={
				<Button
					className="h-auto p-1 text-xs text-muted font-normal"
					onClick={() => setFilters({})}
					size="xs"
					variant="text"
				>
					{t("editor.modes.filters.reset")}
				</Button>
			}
			icon="filter"
			title={t("editor.modes.filters.title")}
		>
			<ReviewMenuSection title={t("editor.modes.filters.date.title")}>
				<ReviewDateFilter
					onChange={(value) =>
						setFilters({
							...filters,
							afterDate: value.from?.toISOString(),
							beforeDate: value.to?.toISOString(),
						})
					}
					value={{
						from: filters.afterDate ? new Date(filters.afterDate) : null,
						to: filters.beforeDate ? new Date(filters.beforeDate) : null,
					}}
				/>
			</ReviewMenuSection>
			<ReviewMenuSection title={t("editor.modes.filters.authors.title")}>
				<ReviewAuthorsFilter
					onChange={(emails) => setFilters({ ...filters, authors: emails })}
					selectedEmails={filters.authors ?? null}
				/>
			</ReviewMenuSection>
		</ReviewMenu>
	);
};
