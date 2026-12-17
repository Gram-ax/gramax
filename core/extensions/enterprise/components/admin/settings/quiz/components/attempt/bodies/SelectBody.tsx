import { Badge } from "@ui-kit/Badge";
import { type BodyProps, Field } from "./Field";

export const SelectBody = ({ question, values }: BodyProps) => {
	const chosen = question.answers.filter((answer) => Boolean(values[answer.id]));
	return (
		<Field icon="chevrons-up-down">
			{chosen.map((answer) =>
				question.multiple ? (
					<Badge focus="low" key={answer.id} size="sm">
						{answer.title}
					</Badge>
				) : (
					<span key={answer.id}>{answer.title}</span>
				),
			)}
		</Field>
	);
};
