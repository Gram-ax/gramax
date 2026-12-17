import t from "@ext/localization/locale/translate";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import { type CorrectRange, formatCorrectRange } from "../../../analytics/correctKey";
import type { SummaryOf } from "../../../analytics/questionSummaries";
import { formatNumber, formatShare } from "../../format";
import { BarRow } from "./BarRow";
import { CorrectCaption } from "./CorrectCaption";
import { Minis } from "./Minis";

const base = "enterprise.admin.quiz.dashboard.widget";

export const ScaleWidget = ({ summary, correct }: { summary: SummaryOf<"scale">; correct?: CorrectRange | null }) => {
	const total = summary.values.reduce((sum, item) => sum + item.count, 0);
	return (
		<div className="flex flex-col gap-3">
			{correct && <CorrectCaption text={formatCorrectRange(correct, formatNumber)} />}
			<Minis
				items={[
					{ label: t(`${base}.mean`), value: formatNumber(summary.mean) },
					{ label: t(`${base}.median`), value: formatNumber(summary.median) },
					{ label: t(`${base}.min-max`), value: `${formatNumber(summary.min)}–${formatNumber(summary.max)}` },
				]}
			/>
			<div className="flex flex-col">
				{summary.values.map((item) => (
					<BarRow
						accent={
							correct && item.value >= correct.from && item.value <= correct.to
								? CHART_COLORS.green
								: undefined
						}
						emphasis={formatShare(item.count, total)}
						key={item.value}
						label={String(item.value)}
						ratio={total ? item.count / total : 0}
						value={String(item.count)}
					/>
				))}
			</div>
		</div>
	);
};
