import { countOf } from "@ext/enterprise/components/admin/settings/quiz/dashboard/plural";
import { formatQuizAnswerValue } from "@ext/quiz/logic/formatQuizAnswerValue";
import { parseIsoDateRange } from "@ext/quiz/logic/isoDate";
import { type BodyProps, Field } from "./Field";

export const DateBody = ({ question, values }: BodyProps) => {
	const value = Object.values(values)[0];
	const range = parseIsoDateRange(value);
	const days = range ? Math.round((range.to.getTime() - range.from.getTime()) / 86_400_000) + 1 : null;
	return (
		<Field icon="calendar">
			<span>{formatQuizAnswerValue("date", value, question) ?? "—"}</span>
			{days !== null && <span className="text-muted">· {countOf(days, "day")}</span>}
		</Field>
	);
};
