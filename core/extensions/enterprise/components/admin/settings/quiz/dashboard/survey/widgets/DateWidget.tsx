import t from "@ext/localization/locale/translate";
import { useMemo } from "react";
import { dateDistribution } from "../../../analytics/dateDistribution";
import type { SummaryOf } from "../../../analytics/questionSummaries";
import { dayKey } from "../../../analytics/series";
import { rangeToken } from "../../../analytics/surveyFilters";
import { QuizPlot } from "../../chart/QuizPlot";
import { formatDayRange, formatInt, formatShare, formatShortDay } from "../../format";
import { countOf } from "../../plural";
import { BarRow } from "./BarRow";
import { DISTRIBUTION_HEIGHT, DistributionLabels, distributionBars } from "./DistributionLabels";
import { Minis } from "./Minis";

const base = "enterprise.admin.quiz.dashboard.widget";

interface DateWidgetProps {
	summary: SummaryOf<"date">;
	selected?: ReadonlySet<string>;
	onToggle?: (token: string) => void;
}

export const DateWidget = ({ summary, selected, onToggle }: DateWidgetProps) => {
	const distribution = useMemo(() => dateDistribution(summary.byDay, summary.ranges), [summary]);
	if (!distribution) return null;
	const isRange = Boolean(summary.ranges?.length);
	const lengths = summary.rangeDays ?? [];
	const lengthTotal = lengths.reduce((sum, item) => sum + item.count, 0);
	const minis = isRange
		? [
				{ label: t(`${base}.earliest`), value: formatShortDay(distribution.earliest) },
				{ label: t(`${base}.latest`), value: formatShortDay(distribution.latest) },
				{
					label: t(`${base}.typical`),
					value: countOf(distribution.typicalLength ?? 0, "day"),
				},
			]
		: [
				{ label: t(`${base}.earliest`), value: formatShortDay(distribution.earliest) },
				{ label: t(`${base}.latest`), value: formatShortDay(distribution.latest) },
				{
					label: t(`${base}.median-date`),
					value: distribution.median ? formatShortDay(distribution.median) : "—",
				},
			];
	const columns = distribution.bins.map((bin) => {
		const last = new Date(bin.from.getFullYear(), bin.from.getMonth(), bin.from.getDate() + distribution.step - 1);
		const token = rangeToken(dayKey(bin.from), dayKey(last));
		const label = distribution.weekly ? formatDayRange(bin.from, last) : formatShortDay(bin.from);
		return {
			key: bin.from.toISOString(),
			label: formatShortDay(bin.from),
			value: bin.count,
			tooltip: t(`${base}.bin-tip`, {
				label,
				count: countOf(bin.count, "answer"),
				share: formatShare(bin.count, summary.answered),
			}),
			selected: selected?.has(token),
			onClick: onToggle ? () => onToggle(token) : undefined,
		};
	});
	return (
		<div className="flex flex-col gap-4">
			<Minis items={minis} />
			<div className="flex flex-col gap-2">
				<span className="text-sm font-medium">
					{t(
						isRange
							? `${base}.range-coverage`
							: distribution.weekly
								? `${base}.per-week`
								: `${base}.per-day`,
					)}
				</span>
				<div className="pb-4">
					<QuizPlot bars={distributionBars(columns)} compact height={DISTRIBUTION_HEIGHT}>
						{(layout) => <DistributionLabels columns={columns} layout={layout} />}
					</QuizPlot>
				</div>
			</div>
			{isRange && (
				<div className="flex flex-col">
					<span className="px-2 pb-1 text-sm font-medium">{t(`${base}.length-title`)}</span>
					{lengths.map((item) => (
						<BarRow
							emphasis={formatShare(item.count, lengthTotal)}
							key={item.days}
							label={countOf(item.days, "day")}
							ratio={lengthTotal ? item.count / lengthTotal : 0}
							value={formatInt(item.count)}
						/>
					))}
				</div>
			)}
		</div>
	);
};
