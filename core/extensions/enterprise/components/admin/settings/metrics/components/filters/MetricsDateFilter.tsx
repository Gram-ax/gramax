import DateUtils from "@core-ui/utils/dateUtils";
import t from "@ext/localization/locale/translate";
import { Calendar } from "@ui-kit/Calendar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, DropdownMenuTriggerButton } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import dayjs from "dayjs";
import "dayjs/locale/ru";
// biome-ignore lint/style/noRestrictedImports: legacy styled component, migrate to Tailwind later
import styled from "@emotion/styled";
import { type FC, useMemo, useState } from "react";
import { getDateRangeForInterval, type MetricsInterval, type PresetInterval } from "../../utils";

interface MetricsDateFilterProps {
	interval: MetricsInterval;
	disabled: boolean;
	label?: string;
	dateRange: { startDate: string; endDate: string };
	onChange: (interval: MetricsInterval, startDate: string, endDate: string) => Promise<void>;
	allTime?: { label: string; isActive: boolean; onSelect: () => void };
}

const PRESET_OPTIONS: { key: PresetInterval; labelKey: Parameters<typeof t>[0] }[] = [
	{ key: "day", labelKey: "metrics.filters.date.today" },
	{ key: "yesterday", labelKey: "metrics.filters.date.yesterday" },
	{ key: "thisWeek", labelKey: "metrics.filters.date.this-week" },
	{ key: "week", labelKey: "metrics.filters.date.last-7-days" },
	{ key: "last28Days", labelKey: "metrics.filters.date.last-28-days" },
	{ key: "month", labelKey: "metrics.filters.date.this-month" },
	{ key: "lastMonth", labelKey: "metrics.filters.date.last-month" },
	{ key: "year", labelKey: "metrics.filters.date.this-year" },
];

const StyledDropdownMenuTriggerButton = styled(DropdownMenuTriggerButton)`
	&&,
	&&:hover,
	&&:active,
	&&:focus,
	&&[data-state="open"] {
		background-color: var(--color-black);
		color: var(--color-white);
		width: fit-content;
		flex-shrink: 0;
	}
`;

const MetricsDateFilter: FC<MetricsDateFilterProps> = ({ interval, disabled, label, dateRange, onChange, allTime }) => {
	const [isOpen, setIsOpen] = useState(false);

	const currentDateRange = useMemo(
		() => ({
			from: new Date(dateRange.startDate),
			to: dayjs(dateRange.endDate).subtract(1, "day").toDate(),
		}),
		[dateRange.startDate, dateRange.endDate],
	);

	const handlePresetClick = async (preset: PresetInterval) => {
		const { startDate, endDate } = getDateRangeForInterval(preset);
		await onChange(preset, startDate, endDate);
	};

	const handleCalendarChange = async (range: { from: Date; to: Date } | undefined) => {
		if (range?.from && range?.to) {
			const startDate = dayjs(range.from).format("YYYY-MM-DD");
			const endDate = dayjs(range.to).add(1, "day").format("YYYY-MM-DD");
			await onChange("custom", startDate, endDate);
		}
	};

	const getDisplayValue = () => {
		const formatter = DateUtils.getDateFormatter({
			year: "numeric",
			month: "short",
			day: "numeric",
		});
		return formatter.formatRange(currentDateRange.from, currentDateRange.to);
	};

	return (
		<DropdownMenu onOpenChange={setIsOpen} open={isOpen}>
			<DropdownMenuTrigger asChild>
				<StyledDropdownMenuTriggerButton disabled={disabled} variant="outline">
					<Icon icon="calendar" />
					<p className="whitespace-nowrap">{label ?? getDisplayValue()}</p>
				</StyledDropdownMenuTriggerButton>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				className="max-w-none p-0 font-sans font-normal"
				style={{ maxWidth: "var(--radix-dropdown-menu-content-available-width)" }}
			>
				<div className="flex flex-col sm:flex-row">
					<div className="grid grid-cols-2 shrink-0 border-b border-secondary-border sm:flex sm:flex-col sm:border-b-0 sm:border-r">
						{allTime && (
							<button
								className={`col-span-2 min-h-11 px-3 py-2 text-left text-sm sm:col-span-1 sm:min-h-0 sm:px-4 sm:whitespace-nowrap hover:bg-secondary-bg-hover transition-colors ${
									allTime.isActive ? "bg-primary-bg-hover font-medium" : ""
								}`}
								onClick={allTime.onSelect}
								type="button"
							>
								{allTime.label}
							</button>
						)}
						{PRESET_OPTIONS.map((preset) => (
							<button
								className={`min-h-11 px-3 py-2 text-left text-sm sm:min-h-0 sm:px-4 sm:whitespace-nowrap hover:bg-secondary-bg-hover transition-colors ${
									!allTime?.isActive && interval === preset.key
										? "bg-primary-bg-hover font-medium"
										: ""
								}`}
								key={preset.key}
								onClick={() => handlePresetClick(preset.key)}
								type="button"
							>
								{t(preset.labelKey)}
							</button>
						))}
					</div>
					<div className="flex justify-center shrink-0">
						<Calendar
							className="rounded-md border-0 bg-transparent shadow-none"
							disabled={{ after: new Date() }}
							mode="range"
							onSelect={handleCalendarChange}
							selected={currentDateRange}
							style={{ boxShadow: "none" }}
						/>
					</div>
				</div>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

export default MetricsDateFilter;
