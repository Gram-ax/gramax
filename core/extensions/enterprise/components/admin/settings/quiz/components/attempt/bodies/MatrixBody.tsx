import t from "@ext/localization/locale/translate";
import { MATRIX_NOT_APPLICABLE, toColumnList } from "@ext/quiz/logic/matrixValues";
import { type BodyProps, verdictClass } from "./Field";

export const MatrixBody = ({ question, values, result }: BodyProps) => {
	const titles = new Map((question.columns ?? []).map((column) => [column.id, column.title]));
	titles.set(MATRIX_NOT_APPLICABLE, t("quiz.matrix.not-applicable"));
	const titlesOf = (value: unknown) =>
		toColumnList(typeof value === "string" ? value.split(",") : value)
			.map((id) => titles.get(id) ?? id)
			.join(", ");
	return (
		<div className="flex flex-col divide-y divide-secondary-border rounded-md border border-secondary-border text-sm">
			{question.answers.map((row) => {
				const chosen = titlesOf(values[row.id]);
				const expected = result?.correctValues?.[row.id];
				const expectedTitle = expected === undefined ? undefined : titlesOf(expected);
				const isRight = expectedTitle === undefined ? undefined : expectedTitle === chosen;
				return (
					<div className="flex items-center justify-between gap-3 px-3 py-1.5" key={row.id}>
						<span className="min-w-0 text-muted">{row.title || row.label || row.id}</span>
						<span className="flex shrink-0 items-center gap-2">
							<span className={verdictClass(isRight)}>{chosen || "—"}</span>
							{isRight === false && <span className="text-muted">({expectedTitle})</span>}
						</span>
					</div>
				);
			})}
		</div>
	);
};
