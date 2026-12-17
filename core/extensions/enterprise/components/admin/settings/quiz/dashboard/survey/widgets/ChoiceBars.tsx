import t from "@ext/localization/locale/translate";
import type { SummaryOf } from "../../../analytics/questionSummaries";
import type { QuizStoredQuestion } from "../../../types/QuizComponentTypes";
import { formatShare } from "../../format";
import { BarRow } from "./BarRow";

interface ChoiceBarsProps {
	question: QuizStoredQuestion;
	summary: SummaryOf<"choice">;
	baseline: SummaryOf<"choice"> | null;
	selected: ReadonlySet<string>;
	onToggle: (answerId: string) => void;
}

const base = "enterprise.admin.quiz.dashboard.widget";

export const ChoiceBars = ({ question, summary, baseline, selected, onToggle }: ChoiceBarsProps) => {
	const titles = new Map(question.answers.map((answer) => [answer.id, answer.title]));
	const total = summary.answered;
	return (
		<div className="flex flex-col">
			{summary.options.map((option) => {
				const ghost = baseline?.options.find((item) => item.answerId === option.answerId);
				const ghostShare = ghost && baseline?.answered ? ghost.count / baseline.answered : null;
				const share = formatShare(option.count, total);
				return (
					<BarRow
						dimmed={selected.size > 0 && !selected.has(option.answerId)}
						emphasis={share}
						ghost={ghostShare}
						key={option.answerId}
						label={titles.get(option.answerId) ?? option.answerId}
						onClick={() => onToggle(option.answerId)}
						ratio={total ? option.count / total : 0}
						selected={selected.has(option.answerId)}
						tooltip={
							<span className="flex flex-col">
								<span>{t(`${base}.bar-tip`, { share, count: option.count, total })}</span>
								<span className="text-muted">
									{ghostShare === null
										? t(`${base}.bar-hint`)
										: t(`${base}.bar-ghost`, {
												share: formatShare(ghost?.count ?? 0, baseline?.answered ?? 0),
											})}
								</span>
							</span>
						}
						value={String(option.count)}
					/>
				);
			})}
		</div>
	);
};
