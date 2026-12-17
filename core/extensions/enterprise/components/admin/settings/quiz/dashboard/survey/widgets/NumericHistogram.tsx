import t from "@ext/localization/locale/translate";
import { type CorrectRange, formatCorrectRange } from "../../../analytics/correctKey";
import type { SummaryOf } from "../../../analytics/questionSummaries";
import { rangeToken } from "../../../analytics/surveyFilters";
import { QuizPlot } from "../../chart/QuizPlot";
import { formatNumber, formatShare } from "../../format";
import { countOf } from "../../plural";
import { CorrectCaption } from "./CorrectCaption";
import { DISTRIBUTION_HEIGHT, DistributionLabels, distributionBars } from "./DistributionLabels";
import { Minis } from "./Minis";

const base = "enterprise.admin.quiz.dashboard.widget";

interface NumericHistogramProps {
	summary: SummaryOf<"numeric">;
	correct?: CorrectRange | null;
	unit?: string;
	selected?: ReadonlySet<string>;
	onToggle?: (token: string) => void;
}

export const NumericHistogram = ({ summary, correct, unit, selected, onToggle }: NumericHistogramProps) => {
	const total = summary.bins.reduce((sum, bin) => sum + bin.count, 0);
	const [only] = summary.bins;
	if (summary.bins.length === 1 && only.from === only.to)
		return (
			<span className="text-sm">
				{t(`${base}.same-value`, { count: only.count, value: formatNumber(only.from) })}
			</span>
		);
	const columns = summary.bins.map((bin, index) => {
		const label =
			bin.from === bin.to ? formatNumber(bin.from) : `${formatNumber(bin.from)}–${formatNumber(bin.to)}`;
		const token = rangeToken(bin.from, bin.to, bin.openEnd);
		return {
			key: String(index),
			label,
			value: bin.count,
			tooltip: t(`${base}.bin-tip`, {
				label: unit ? `${label} ${unit}` : label,
				count: countOf(bin.count, "answer"),
				share: formatShare(bin.count, total),
			}),
			highlight: correct ? bin.to >= correct.from && bin.from <= correct.to : false,
			selected: selected?.has(token),
			onClick: onToggle ? () => onToggle(token) : undefined,
		};
	});
	return (
		<div className="flex flex-col gap-4">
			{correct && <CorrectCaption text={formatCorrectRange(correct, formatNumber)} />}
			<Minis
				items={[
					{ label: t(`${base}.mean`), value: formatNumber(summary.mean) },
					{ label: t(`${base}.median`), value: formatNumber(summary.median) },
					{ label: t(`${base}.min-max`), value: `${formatNumber(summary.min)}–${formatNumber(summary.max)}` },
				]}
			/>
			<div className="pb-4">
				<QuizPlot bars={distributionBars(columns)} compact height={DISTRIBUTION_HEIGHT}>
					{(layout) => <DistributionLabels columns={columns} layout={layout} />}
				</QuizPlot>
			</div>
		</div>
	);
};
