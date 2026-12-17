import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import FilterDropdownTrigger from "@ext/enterprise/components/admin/settings/metrics/components/filters/FilterDropdownTrigger";
import FilterMultiSelectSubmenu from "@ext/enterprise/components/admin/settings/metrics/components/filters/FilterMultiSelectSubmenu";
import t from "@ext/localization/locale/translate";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
} from "@ui-kit/Dropdown";
import { useState } from "react";
import type { FeedbackKind, ProcessedStatus, ReportFilters, ReportOptionsList } from "../reportTypes";
import { useReportOptions } from "./useReportOptions";

interface ListTexts {
	icon: IconCode;
	label: string;
	search: string;
	noResults: string;
}

const listTexts = (list: ReportOptionsList): ListTexts => {
	switch (list) {
		case "catalogs":
			return {
				icon: "book-open",
				label: t("metrics.filters.catalog.placeholder"),
				search: t("metrics.filters.catalog.search"),
				noResults: t("metrics.filters.catalog.no-results"),
			};
		case "articles":
			return {
				icon: "file-text",
				label: t("enterprise.admin.feedback.report.filters.articles"),
				search: t("enterprise.admin.feedback.report.filters.articles-search"),
				noResults: t("enterprise.admin.feedback.report.filters.articles-none"),
			};
		case "authors":
			return {
				icon: "users",
				label: t("enterprise.admin.feedback.report.filters.authors"),
				search: t("enterprise.admin.feedback.report.filters.authors-search"),
				noResults: t("enterprise.admin.feedback.report.filters.authors-none"),
			};
	}
};

interface ReportOptionsSubmenuProps {
	kind: FeedbackKind;
	list: ReportOptionsList;
	selected: string[];
	onChange: (selected: string[]) => void;
}

const ReportOptionsSubmenu = ({ kind, list, selected, onChange }: ReportOptionsSubmenuProps) => {
	const { fetchItems, getItemLabel, renderItem } = useReportOptions(kind, list);
	const { icon, label, search, noResults } = listTexts(list);

	return (
		<FilterMultiSelectSubmenu
			clearText={t("metrics.filters.catalog.clear-selection")}
			fetchItems={fetchItems}
			getItemLabel={getItemLabel}
			icon={icon}
			label={label}
			noResultsText={noResults}
			onClear={() => onChange([])}
			onToggle={(value) =>
				onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value])
			}
			renderItem={renderItem}
			searchPlaceholder={search}
			selected={selected}
		/>
	);
};

interface ReportFilterDropdownProps {
	kind: FeedbackKind;
	lists: ReportOptionsList[];
	filters: ReportFilters;
	onChange: (update: Partial<ReportFilters>) => void;
}

export const ReportFilterDropdown = ({ kind, lists, filters, onChange }: ReportFilterDropdownProps) => {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<DropdownMenu onOpenChange={setIsOpen} open={isOpen}>
			<FilterDropdownTrigger
				disabled={false}
				hasActiveFilters={Boolean(filters.status) || lists.some((list) => filters[list].length > 0)}
			/>
			<DropdownMenuContent align="start" className="min-w-56 font-sans font-normal">
				{lists.map((list) => (
					<ReportOptionsSubmenu
						key={list}
						kind={kind}
						list={list}
						onChange={(selected) => onChange({ [list]: selected })}
						selected={filters[list]}
					/>
				))}
				<DropdownMenuSeparator />
				<DropdownMenuLabel>{t("enterprise.admin.feedback.report.filters.status")}</DropdownMenuLabel>
				<DropdownMenuRadioGroup
					onValueChange={(value) => onChange({ status: value === "all" ? null : (value as ProcessedStatus) })}
					value={filters.status ?? "all"}
				>
					{(["all", "unprocessed", "processed"] as const).map((value) => (
						<DropdownMenuRadioItem key={value} value={value}>
							{t(`enterprise.admin.feedback.report.filters.status-${value}`)}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};
