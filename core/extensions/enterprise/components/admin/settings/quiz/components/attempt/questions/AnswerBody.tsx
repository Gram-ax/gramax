import type { QuizStoredQuestion } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import type { QuizUser, StoredAnswer } from "@ext/markdown/elements/answer/types";
import { getAnswerType, hasNumberValue } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionResult } from "@ext/markdown/elements/question/types";
import { DateBody } from "../bodies/DateBody";
import { MatrixBody } from "../bodies/MatrixBody";
import { NumberBody } from "../bodies/NumberBody";
import { RankingBody } from "../bodies/RankingBody";
import { SelectBody } from "../bodies/SelectBody";
import { TextBody } from "../bodies/TextBody";
import { UserBody } from "../bodies/UserBody";
import { OptionItem } from "./OptionItem";

const toUsers = (value: unknown): QuizUser[] => (Array.isArray(value) ? value : []);

interface AnswerBodyProps {
	question: QuizStoredQuestion;
	values: StoredAnswer;
	result?: QuestionResult;
	isNull: boolean;
}

export const AnswerBody = ({ question, values, result, isNull }: AnswerBodyProps) => {
	const props = { question, values, result };
	switch (question.type) {
		case "text":
			return <TextBody {...props} />;
		case "date":
			return <DateBody {...props} />;
		case "ranking":
			return <RankingBody {...props} />;
		case "matrix":
			return <MatrixBody {...props} />;
		case "user":
			return <UserBody users={question.answers.flatMap((answer) => toUsers(values[answer.id]))} />;
		case "select":
			if (isNull) return <SelectBody {...props} />;
			break;
		default:
			if (hasNumberValue(question.type)) return <NumberBody {...props} />;
	}
	const type = getAnswerType(question.type, question.multiple);
	return (
		<div className="flex flex-col">
			{question.answers.map((answer) => (
				<OptionItem
					answer={answer}
					isNull={isNull}
					key={answer.id}
					type={type}
					value={values[answer.id] || false}
				/>
			))}
		</div>
	);
};
