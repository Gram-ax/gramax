import { cn } from "@core-ui/utils/cn";
import type {
	QuizStoredQuestion,
	QuizTestData,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import t from "@ext/localization/locale/translate";
import { getAvailableChildrens } from "@ext/markdown/elements/answer/edit/logic/getAvailableChildrens";
import { getLeftComponentByType } from "@ext/markdown/elements/answer/edit/logic/getLeftComponentByType";
import type { AnswerType, QuizUser, StoredAnswer } from "@ext/markdown/elements/answer/types";
import { getAnswerType } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { Question, QuestionResult } from "@ext/markdown/elements/question/types";
import { formatQuizAnswerValue } from "@ext/quiz/logic/formatQuizAnswerValue";
import { isAnswersCorrect } from "@ext/quiz/logic/isAnswersCorrect";
import { getVisibility, isAnswerable, toConditionalQuestions, type Visibility } from "@ext/quiz/logic/visibility";
import {
	Stepper,
	StepperIndicator,
	StepperItem,
	StepperSeparator,
	StepperTitle,
	StepperTrigger,
} from "@ui-kit/Stepper";
import { useMemo } from "react";
import { hasStructuredAnswer, QuizStructuredAnswer } from "./QuizStructuredAnswer";
import { QuizUserAnswer } from "./QuizUserAnswer";

interface ListItemProps {
	questionId: string;
	answer: QuizTestData["questions"][number]["answers"][number];
	type: AnswerType;
	mappedAnswers: Map<string, StoredAnswer>;
	isNull: boolean;
}

const toUsers = (value: unknown): QuizUser[] => (Array.isArray(value) ? value : []);

const toScorableQuestion = (question: QuizStoredQuestion, visibility: Visibility): Question => {
	const type = getAnswerType(question.type, question.multiple);
	return {
		...question,
		answers: Object.fromEntries(
			question.answers
				.filter((answer) => visibility.answers.has(answer.id))
				.map((answer) => [answer.id, { ...answer, type }]),
		),
	};
};

const ListItem = ({ answer, questionId, mappedAnswers, type, isNull }: ListItemProps) => {
	const value = mappedAnswers.get(questionId)?.[answer.id] || false;
	const formatted = formatQuizAnswerValue(type, value);
	const { left } = getAvailableChildrens(type);
	const input = left ? getLeftComponentByType({ type, value, disabled: true }) : null;

	return (
		<div className="flex items-center gap-2">
			{input}
			<span
				className={cn(
					!isNull && answer.correct && "text-status-success",
					!isNull && !answer.correct && value && "text-status-error",
				)}
			>
				{formatted ?? answer.title}
			</span>
		</div>
	);
};

export const QuestionsList = ({ data, scored }: { data: QuizTestData; scored: boolean }) => {
	const mappedAnswers = useMemo(() => {
		return new Map<string, StoredAnswer>(data?.answers.map((answer) => [answer.questionId, answer.answersIds]));
	}, [data?.answers]);

	const visibility = useMemo(
		() => getVisibility(toConditionalQuestions(data?.questions ?? []), Object.fromEntries(mappedAnswers)),
		[data?.questions, mappedAnswers],
	);

	const shownQuestions = useMemo(
		() => (data?.questions ?? []).filter((question) => isAnswerable(visibility, question.id)),
		[data?.questions, visibility],
	);

	const results = useMemo(() => {
		if (!scored) return new Map<string, QuestionResult>();
		const questions = new Map(
			shownQuestions.map((question) => [question.id, toScorableQuestion(question, visibility)]),
		);
		const answers = shownQuestions.map((question) => ({
			questionId: question.id,
			answersIds: Object.fromEntries(
				Object.entries(mappedAnswers.get(question.id) ?? {}).filter(([answerId]) =>
					visibility.answers.has(answerId),
				),
			),
		}));
		return new Map(
			isAnswersCorrect(questions, answers, { includeCorrectAnswersIds: true }).map((result) => [
				result.questionId,
				result,
			]),
		);
	}, [scored, shownQuestions, mappedAnswers, visibility]);

	if (!data) return;

	const scoredResults = [...results.values()].filter((result) => result.isCorrect !== null);
	const correctCount = scoredResults.filter((result) => result.isCorrect).length;

	return (
		<>
			<div className="text-primary-fg mb-4">
				{correctCount > 0 ? (
					<>
						{t("enterprise.admin.quiz.test-info.correct-answers-count")}: {correctCount} (
						{((correctCount / (scoredResults.length || 1)) * 100).toFixed()}%)
					</>
				) : (
					<>
						{t("enterprise.admin.quiz.test-info.answers-count")}: {data?.answers?.length}
					</>
				)}
			</div>
			<Stepper className="w-full" orientation="vertical">
				{shownQuestions.map((question, index) => {
					const result = results.get(question.id);
					const isNullAnswers = !scored || !result || result.isCorrect === null;
					const answerType = getAnswerType(question.type, question.multiple);
					const visibleAnswers = question.answers.filter((answer) => visibility.answers.has(answer.id));
					return (
						<StepperItem
							className="not-last:flex-1 relative items-start"
							disabled
							key={question.id}
							step={index + 1}
						>
							<StepperTrigger className="items-start rounded pb-12 last:pb-0" style={{ opacity: "1" }}>
								<StepperIndicator
									asChild
									className={cn(
										"text-primary-bg",
										!isNullAnswers && result.isCorrect
											? "bg-status-success hover:bg-status-success-hover"
											: !isNullAnswers && "bg-status-error hover:bg-status-error-hover",
										isNullAnswers && "bg-status-info hover:bg-status-info-hover",
									)}
								>
									{index + 1}
								</StepperIndicator>
								<div className="px-2 text-left">
									<StepperTitle className="text-lg mb-2">{question.title}</StepperTitle>
									{hasStructuredAnswer(question.type) ? (
										<QuizStructuredAnswer
											question={{ ...question, answers: visibleAnswers }}
											result={result}
											values={mappedAnswers.get(question.id) ?? {}}
										/>
									) : (
										visibleAnswers.map((answer) =>
											answerType === "user" ? (
												<QuizUserAnswer
													key={answer.id}
													users={toUsers(mappedAnswers.get(question.id)?.[answer.id])}
												/>
											) : (
												<ListItem
													answer={answer}
													isNull={isNullAnswers}
													key={answer.id}
													mappedAnswers={mappedAnswers}
													questionId={question.id}
													type={answerType}
												/>
											),
										)
									)}
								</div>
							</StepperTrigger>
							{index + 1 < shownQuestions.length && (
								<StepperSeparator className="absolute inset-y-0 left-3 top-[calc(1.5rem+0.125rem)] -order-1 m-0 -translate-x-1/2 group-data-[orientation=vertical]/stepper:h-[calc(100%-1.5rem-0.25rem)] group-data-[orientation=horizontal]/stepper:w-[calc(100%-1.5rem-0.25rem)] group-data-[orientation=horizontal]/stepper:flex-none" />
							)}
						</StepperItem>
					);
				})}
			</Stepper>
		</>
	);
};
