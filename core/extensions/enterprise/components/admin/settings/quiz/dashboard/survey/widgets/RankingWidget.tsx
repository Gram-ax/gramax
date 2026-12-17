import t from "@ext/localization/locale/translate";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import type { RankingCorrectness } from "../../../analytics/correctKey";
import type { SummaryOf } from "../../../analytics/questionSummaries";
import type { QuizStoredQuestion } from "../../../types/QuizComponentTypes";
import { formatNumber, formatPercent } from "../../format";
import { BarRow } from "./BarRow";
import { CorrectCaption } from "./CorrectCaption";

interface RankingWidgetProps {
	question: QuizStoredQuestion;
	summary: SummaryOf<"ranking">;
	correctness?: RankingCorrectness | null;
}

const base = "enterprise.admin.quiz.dashboard.widget";

export const RankingWidget = ({ question, summary, correctness }: RankingWidgetProps) => {
	const titles = new Map(question.answers.map((answer) => [answer.id, answer.title]));
	const places = question.answers.length;
	const order = correctness
		? [...correctness.correctPlaces].sort((a, b) => a[1] - b[1]).map(([id]) => titles.get(id) ?? id)
		: [];
	return (
		<div className="flex flex-col gap-2">
			{correctness && (
				<div className="flex flex-col gap-0.5">
					<CorrectCaption text={order.join(" → ")} />
					{correctness.exactShare !== null && (
						<span className="text-sm text-muted">
							{t(`${base}.exact-order`, { p: formatPercent(correctness.exactShare) })}
						</span>
					)}
				</div>
			)}
			<div className="flex flex-col">
				{summary.items.map((item) => {
					const right = correctness?.placedRight.get(item.answerId);
					const place = correctness?.correctPlaces.get(item.answerId);
					return (
						<BarRow
							accent={place === undefined ? undefined : CHART_COLORS.green}
							key={item.answerId}
							label={titles.get(item.answerId) ?? item.answerId}
							ratio={(places - item.avgPlace + 1) / places}
							sub={
								place === undefined || right === undefined
									? t(`${base}.avg-place`)
									: t(`${base}.place-right`, { place, p: formatPercent(right) })
							}
							value={formatNumber(item.avgPlace)}
						/>
					);
				})}
			</div>
		</div>
	);
};
