import FilterDropdownTrigger from "@ext/enterprise/components/admin/settings/metrics/components/filters/FilterDropdownTrigger";
import FilterMultiSelectSubmenu from "@ext/enterprise/components/admin/settings/metrics/components/filters/FilterMultiSelectSubmenu";
import type { PaginatedItemsResponse } from "@ext/enterprise/components/admin/settings/metrics/components/filters/hooks/useInfiniteSelectList";
import { useSearchMetricsCatalogLabels } from "@ext/enterprise/components/admin/settings/metrics/search/filters/useSearchMetricsCatalogLabels";
import type {
	GetSearchMetricsCatalogs,
	MetricsUsersResponse,
} from "@ext/enterprise/components/admin/settings/metrics/types";
import t from "@ext/localization/locale/translate";
import { DropdownMenu, DropdownMenuContent } from "@ui-kit/Dropdown";
import { type FC, useCallback, useState } from "react";

interface SearchMetricsFilterDropdownProps {
	disabled: boolean;
	selectedCatalogs: string[];
	selectedUserEmails: string[];
	onCatalogChange: (catalogs: string[]) => void;
	onUserChange: (emails: string[]) => void;
	getMetricsUsers: (search?: string, limit?: number, cursor?: number) => Promise<MetricsUsersResponse | null>;
	getMetricsCatalogs: GetSearchMetricsCatalogs;
}

const SearchMetricsFilterDropdown: FC<SearchMetricsFilterDropdownProps> = ({
	disabled,
	selectedCatalogs,
	selectedUserEmails,
	onCatalogChange,
	onUserChange,
	getMetricsCatalogs,
	getMetricsUsers,
}) => {
	const [isOpen, setIsOpen] = useState(false);
	const { fetchCatalogs, loadLabels, getLabel } = useSearchMetricsCatalogLabels(getMetricsCatalogs);

	const handleOpenChange = useCallback(
		(open: boolean) => {
			setIsOpen(open);
			if (open) loadLabels(selectedCatalogs);
		},
		[loadLabels, selectedCatalogs],
	);

	const userFetcher = useCallback(
		async (search?: string, limit?: number, cursor?: number): Promise<PaginatedItemsResponse | null> => {
			const result = await getMetricsUsers(search, limit, cursor);
			return result ? { items: result.users, hasMore: result.hasMore, nextCursor: result.nextCursor } : null;
		},
		[getMetricsUsers],
	);

	const handleUserToggle = useCallback(
		(email: string) =>
			onUserChange(
				selectedUserEmails.includes(email)
					? selectedUserEmails.filter((e) => e !== email)
					: [...selectedUserEmails, email],
			),
		[selectedUserEmails, onUserChange],
	);

	const handleCatalogToggle = useCallback(
		(catalog: string) =>
			onCatalogChange(
				selectedCatalogs.includes(catalog)
					? selectedCatalogs.filter((c) => c !== catalog)
					: [...selectedCatalogs, catalog],
			),
		[selectedCatalogs, onCatalogChange],
	);

	return (
		<DropdownMenu onOpenChange={handleOpenChange} open={isOpen}>
			<FilterDropdownTrigger
				disabled={disabled}
				hasActiveFilters={selectedCatalogs.length > 0 || selectedUserEmails.length > 0}
			/>
			<DropdownMenuContent align="start" className="min-w-56 font-sans font-normal">
				<FilterMultiSelectSubmenu
					clearText={t("metrics.filters.catalog.clear-selection")}
					fetchItems={fetchCatalogs}
					getItemLabel={getLabel}
					icon="book-open"
					label={t("metrics.filters.catalog.placeholder")}
					noResultsText={t("metrics.filters.catalog.no-results")}
					onClear={() => onCatalogChange([])}
					onToggle={handleCatalogToggle}
					searchPlaceholder={t("metrics.filters.catalog.search")}
					selected={selectedCatalogs}
				/>
				<FilterMultiSelectSubmenu
					clearText={t("metrics.filters.users.clear-selection")}
					fetchItems={userFetcher}
					icon="users"
					label={t("metrics.filters.users.users-filter")}
					noResultsText={t("metrics.filters.users.no-users-found")}
					onClear={() => onUserChange([])}
					onToggle={handleUserToggle}
					searchPlaceholder={t("metrics.filters.users.search-users")}
					selected={selectedUserEmails}
				/>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

export default SearchMetricsFilterDropdown;
