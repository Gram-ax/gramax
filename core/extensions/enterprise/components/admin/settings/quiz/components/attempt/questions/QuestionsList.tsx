import type { QuizTestData } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { HiddenQuestion } from "./HiddenQuestion";
import { QuestionsSummary } from "./QuestionsSummary";
import { ShownQuestion } from "./ShownQuestion";
import { hasAnswer, useAttemptResults } from "./useAttemptResults";

interface QuestionsListProps {
	data: QuizTestData;
	scored: boolean;
	passed?: boolean | null;
	flaggedQuestionIds?: ReadonlySet<string>;
}

export const QuestionsList = ({ data, scored, passed, flaggedQuestionIds }: QuestionsListProps) => {
	const { questions, shownQuestions, visibility, valuesOf, results } = useAttemptResults(data, scored);
	const scoredResults = scored ? [...results.values()].filter((result) => result.isCorrect !== null) : null;

	return (
		<>
			<QuestionsSummary
				answeredCount={shownQuestions.filter((question) => hasAnswer(valuesOf.get(question.id))).length}
				hiddenCount={questions.length - shownQuestions.length}
				passed={passed}
				scoredResults={scoredResults}
				shownCount={shownQuestions.length}
			/>
			<div className="mt-3 flex flex-col gap-5">
				{questions.map((question) => {
					const index = shownQuestions.indexOf(question);
					if (index === -1)
						return <HiddenQuestion key={question.id} question={question} questions={questions} />;
					return (
						<ShownQuestion
							flagged={Boolean(flaggedQuestionIds?.has(question.id))}
							key={question.id}
							number={index + 1}
							question={{
								...question,
								answers: question.answers.filter((answer) => visibility.answers.has(answer.id)),
							}}
							result={results.get(question.id)}
							scored={scored}
							values={valuesOf.get(question.id) ?? {}}
						/>
					);
				})}
			</div>
		</>
	);
};
