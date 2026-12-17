import { useFilterOptions } from "@ext/enterprise/notifications/center/hooks/useFilterOptions";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import t from "@ext/localization/locale/translate";
import { ChecklistFilter } from "@ext/review/components/Filters/ChecklistFilter";
import { ReviewMenuSection } from "@ext/review/components/Menu/ReviewMenu";
import { useShallow } from "zustand/react/shallow";

// Mounted with the open filter: `v2/filters` aggregates all the user's notifications, so it is asked only to choose.
const CatalogAndActorFilters = () => {
	const options = useFilterOptions();
	const { filters, setFilters } = useNotificationCenterStore(
		useShallow((s) => ({ filters: s.filters, setFilters: s.setFilters })),
	);

	return (
		<>
			<ReviewMenuSection title={t("notifications.center.catalog")}>
				<ChecklistFilter
					isLoading={options.loading}
					onChange={(ids) => setFilters({ ...filters, catalogs: ids ?? undefined })}
					options={options.catalogs}
					placeholder={t("notifications.center.catalog-placeholder")}
					selected={filters.catalogs ?? null}
				/>
			</ReviewMenuSection>
			<ReviewMenuSection title={t("notifications.center.author")}>
				<ChecklistFilter
					isLoading={options.loading}
					onChange={(mails) => setFilters({ ...filters, actors: mails ?? undefined })}
					options={options.actors}
					placeholder={t("editor.modes.filters.authors.placeholder")}
					selected={filters.actors ?? null}
				/>
			</ReviewMenuSection>
		</>
	);
};

export default CatalogAndActorFilters;
