import t from "@ext/localization/locale/translate";
import { type BodyProps, Field, verdictClass } from "./Field";

export const RankingBody = ({ question, values, result }: BodyProps) => {
	const ranked = question.answers
		.filter((answer) => typeof values[answer.id] === "number")
		.sort((a, b) => (values[a.id] as number) - (values[b.id] as number));
	const correct = result?.correctValues;
	if (!ranked.length) return <Field>—</Field>;
	return (
		<ol className="flex flex-col gap-1 text-sm">
			{ranked.map((answer, index) => {
				const place = correct?.[answer.id];
				const isRight = place === undefined ? undefined : place === values[answer.id];
				return (
					<li className="flex items-center gap-2" key={answer.id}>
						<span className="w-5 text-muted">{index + 1}.</span>
						<span className={verdictClass(isRight)}>{answer.title}</span>
						{isRight === false && (
							<span className="text-muted">
								({t("enterprise.admin.quiz.test-info.correct-place")}: {String(place)})
							</span>
						)}
					</li>
				);
			})}
		</ol>
	);
};
