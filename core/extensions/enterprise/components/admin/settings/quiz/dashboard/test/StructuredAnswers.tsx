import { useMemo } from "react";
import { correctRange, matrixCorrectColumns, rankingCorrectness } from "../../analytics/correctKey";
import { summarizeQuestion } from "../../analytics/questionSummaries";
import type { FormAnswer, FormData } from "../../analytics/types";
import type { QuizStoredQuestion } from "../../types/QuizComponentTypes";
import { MatrixHeat } from "../survey/widgets/MatrixHeat";
import { NumericHistogram } from "../survey/widgets/NumericHistogram";
import { RankingWidget } from "../survey/widgets/RankingWidget";
import { ScaleWidget } from "../survey/widgets/ScaleWidget";

interface StructuredAnswersProps {
	data: FormData;
	question: QuizStoredQuestion;
	answers: FormAnswer[];
}

export const StructuredAnswers = ({ data, question, answers }: StructuredAnswersProps) => {
	const summary = useMemo(() => summarizeQuestion(data, question.id, answers), [data, question.id, answers]);
	const range = correctRange(question);
	switch (summary.kind) {
		case "numeric":
			return <NumericHistogram correct={range} summary={summary} />;
		case "scale":
			return <ScaleWidget correct={range} summary={summary} />;
		case "ranking":
			return (
				<RankingWidget
					correctness={rankingCorrectness(answers, question)}
					question={question}
					summary={summary}
				/>
			);
		case "matrix":
			return <MatrixHeat correct={matrixCorrectColumns(question)} question={question} summary={summary} />;
		default:
			return null;
	}
};
