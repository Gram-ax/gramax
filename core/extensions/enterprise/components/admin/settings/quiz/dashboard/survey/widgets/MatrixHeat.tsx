import t from "@ext/localization/locale/translate";
import { MATRIX_NOT_APPLICABLE } from "@ext/quiz/logic/matrixValues";
import { Icon } from "@ui-kit/Icon";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ui-kit/Table";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { sequentialMix } from "../../../analytics/heatScale";
import type { SummaryOf } from "../../../analytics/questionSummaries";
import type { QuizStoredQuestion } from "../../../types/QuizComponentTypes";
import { HeatCell } from "./HeatCell";

interface MatrixHeatProps {
	question: QuizStoredQuestion;
	correct?: Map<string, Set<string>>;
	summary: SummaryOf<"matrix">;
}

export const MatrixHeat = ({ question, summary, correct }: MatrixHeatProps) => {
	const rowTitles = new Map(question.answers.map((answer) => [answer.id, answer.title || answer.label || answer.id]));
	const columnTitles = new Map((question.columns ?? []).map((column) => [column.id, column.title]));
	columnTitles.set(MATRIX_NOT_APPLICABLE, t("enterprise.admin.quiz.dashboard.widget.not-applicable"));
	const columnIds = summary.rows[0]?.cells.map((cell) => cell.columnId) ?? [];

	const counts = summary.rows.flatMap((row) => row.cells.map((cell) => cell.count));
	const [low, high] = [Math.min(...counts), Math.max(...counts)];

	return (
		<Table className="table-fixed" containerClassName="overflow-auto border-0 shadow-none">
			<TableHeader>
				<TableRow>
					<TableHead className="w-56" />
					{columnIds.map((columnId) => (
						<TableHead className="text-center" key={columnId}>
							<TextOverflowTooltip>{columnTitles.get(columnId) ?? columnId}</TextOverflowTooltip>
						</TableHead>
					))}
				</TableRow>
			</TableHeader>
			<TableBody>
				{summary.rows.map((row) => {
					return (
						<TableRow key={row.rowId}>
							<TableCell>
								<TextOverflowTooltip>{rowTitles.get(row.rowId) ?? row.rowId}</TextOverflowTooltip>
							</TableCell>
							{row.cells.map((cell) => (
								<HeatCell key={cell.columnId} mix={sequentialMix(cell.count, low, high)}>
									<span className="inline-flex items-center justify-end gap-1">
										{correct?.get(row.rowId)?.has(cell.columnId) && (
											<Icon className="text-status-success" icon="check" size="sm" />
										)}
										{cell.count}
									</span>
								</HeatCell>
							))}
						</TableRow>
					);
				})}
			</TableBody>
		</Table>
	);
};
