import { cn } from "@core-ui/utils/cn";
import type { QuizStoredQuestion } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { getAvailableChildrens } from "@ext/markdown/elements/answer/edit/logic/getAvailableChildrens";
import { getLeftComponentByType } from "@ext/markdown/elements/answer/edit/logic/getLeftComponentByType";
import type { AnswerType, StoredAnswer } from "@ext/markdown/elements/answer/types";
import { formatQuizAnswerValue } from "@ext/quiz/logic/formatQuizAnswerValue";

interface OptionItemProps {
	answer: QuizStoredQuestion["answers"][number];
	type: AnswerType;
	value: StoredAnswer[string];
	isNull: boolean;
}

export const OptionItem = ({ answer, type, value, isNull }: OptionItemProps) => {
	const formatted = formatQuizAnswerValue(type, value);
	const { left } = getAvailableChildrens(type);
	const input = left ? getLeftComponentByType({ type, value, disabled: true }) : null;
	const isRight = !isNull && answer.correct;
	const isWrong = !isNull && !answer.correct && Boolean(value);

	return (
		<div
			className={cn(
				"flex items-center gap-2 rounded-md px-2 py-1 text-sm",
				isRight && "bg-status-success-bg",
				isWrong && "bg-status-error-bg",
			)}
		>
			{input && <span className="pointer-events-none flex">{input}</span>}
			<span className={cn(isRight && "text-status-success", isWrong && "text-status-error")}>
				{formatted ?? answer.title}
			</span>
		</div>
	);
};
