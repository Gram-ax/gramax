import { formatTextFields } from "@ext/quiz/logic/formatQuizAnswerValue";
import { type BodyProps, Field } from "./Field";

export const TextBody = ({ question, values }: BodyProps) => (
	<Field>
		<span className="min-w-0 break-words">{formatTextFields(question.answers, values) ?? "—"}</span>
	</Field>
);
