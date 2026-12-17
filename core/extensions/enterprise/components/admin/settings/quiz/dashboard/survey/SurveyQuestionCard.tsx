import t from "@ext/localization/locale/translate";
import { Card } from "@ui-kit/Card";
import { EmptyState } from "@ui-kit/EmptyState";
import { QuestionCard } from "./QuestionCard";
import { QuestionSelect } from "./QuestionSelect";
import type { QuestionCardModel } from "./useSurveyDashboard";

interface SurveyQuestionCardProps {
	cards: QuestionCardModel[];
	active: QuestionCardModel | null;
	nameOf?: (mail: string) => string;
	onSelect: (questionId: string) => void;
	onToggle: (questionId: string, answerId: string) => void;
	onOpenAttempt: (answerId: number, userMail: string) => void;
}

export const SurveyQuestionCard = ({
	cards,
	active,
	nameOf,
	onSelect,
	onToggle,
	onOpenAttempt,
}: SurveyQuestionCardProps) => (
	<Card className="flex min-w-0 shrink-0 flex-col gap-4 p-6">
		<div className="flex flex-wrap items-center justify-between gap-3">
			<h6 className="font-medium">{t("enterprise.admin.quiz.dashboard.card.title")}</h6>
			{active && (
				<QuestionSelect
					onChange={onSelect}
					options={cards.map((card) => ({
						value: card.question.id,
						label: `${card.number}. ${card.question.title}`,
					}))}
					value={active.question.id}
				/>
			)}
		</div>
		{active ? (
			<QuestionCard model={active} nameOf={nameOf} onOpenAttempt={onOpenAttempt} onToggle={onToggle} />
		) : (
			<EmptyState>{t("enterprise.admin.quiz.dashboard.card.no-questions")}</EmptyState>
		)}
	</Card>
);
