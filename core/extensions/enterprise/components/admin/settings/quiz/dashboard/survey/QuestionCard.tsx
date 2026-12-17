import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { FEW_DATA_BELOW } from "../../analytics/itemStats";
import { formatCondition } from "./questionCondition";
import type { QuestionCardModel } from "./useSurveyDashboard";
import { ChoiceBars } from "./widgets/ChoiceBars";
import { DateWidget } from "./widgets/DateWidget";
import { MatrixHeat } from "./widgets/MatrixHeat";
import { NumericHistogram } from "./widgets/NumericHistogram";
import { RankingWidget } from "./widgets/RankingWidget";
import { ScaleWidget } from "./widgets/ScaleWidget";
import { TextList } from "./widgets/TextList";
import { UserTop } from "./widgets/UserTop";

interface QuestionCardProps {
	model: QuestionCardModel;
	nameOf?: (mail: string) => string;
	onToggle: (questionId: string, answerId: string) => void;
	onOpenAttempt?: (answerId: number, userMail: string) => void;
}

const Widget = ({ model, nameOf, onToggle, onOpenAttempt }: QuestionCardProps) => {
	const { question, summary, baseline, selected } = model;
	const toggle = (answerId: string) => onToggle(question.id, answerId);
	switch (summary.kind) {
		case "choice":
			return (
				<ChoiceBars
					baseline={baseline?.kind === "choice" ? baseline : null}
					onToggle={toggle}
					question={question}
					selected={selected}
					summary={summary}
				/>
			);
		case "text":
			return <TextList nameOf={nameOf} onOpenAttempt={onOpenAttempt} summary={summary} />;
		case "date":
			return <DateWidget onToggle={toggle} selected={selected} summary={summary} />;
		case "user":
			return <UserTop onToggle={toggle} selected={selected} summary={summary} />;
		case "numeric":
			return <NumericHistogram onToggle={toggle} selected={selected} summary={summary} unit={question.unit} />;
		case "scale":
			return <ScaleWidget summary={summary} />;
		case "ranking":
			return <RankingWidget question={question} summary={summary} />;
		case "matrix":
			return <MatrixHeat question={question} summary={summary} />;
	}
};

export const QuestionCard = ({ model, nameOf, onToggle, onOpenAttempt }: QuestionCardProps) => {
	const { question, summary, condition } = model;
	return (
		<div className="flex min-w-0 flex-col gap-3">
			<div className="flex flex-col gap-2">
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
					<span>{t(`enterprise.admin.quiz.dashboard.card.type.${question.type}`)}</span>
					{!question.required && <span>{t("enterprise.admin.quiz.dashboard.card.optional")}</span>}
					<span>
						{t("enterprise.admin.quiz.dashboard.card.answered", {
							answered: summary.answered,
							seen: summary.seen,
						})}
					</span>
					{summary.seen < FEW_DATA_BELOW && (
						<Badge focus="low" size="sm" status="warning">
							{t("enterprise.admin.quiz.dashboard.card.few-data")}
						</Badge>
					)}
				</div>
				{condition.length > 0 && (
					<TextOverflowTooltip className="rounded-md bg-primary-bg px-3 py-2 text-sm">
						{t("enterprise.admin.quiz.dashboard.card.condition", { condition: formatCondition(condition) })}
					</TextOverflowTooltip>
				)}
			</div>
			{summary.answered === 0 && summary.kind !== "choice" ? (
				<span className="text-sm text-muted">{t("enterprise.admin.quiz.dashboard.card.no-answers")}</span>
			) : (
				<Widget model={model} nameOf={nameOf} onOpenAttempt={onOpenAttempt} onToggle={onToggle} />
			)}
		</div>
	);
};
