import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { StoredAnswer, StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import type { MatrixColumn } from "@ext/markdown/elements/question/types";
import { MATRIX_NOT_APPLICABLE, toColumnList } from "@ext/quiz/logic/matrixValues";
import { Checkbox } from "@ui-kit/Checkbox";
import { Label } from "@ui-kit/Label";
import { RadioGroup, RadioGroupItem } from "@ui-kit/RadioGroup";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ui-kit/Table";
import type { ReactNode } from "react";
import { shallow } from "zustand/shallow";

type Row = StoredAnswer;

const correctnessClassName = (isCorrect: boolean | undefined, checked: boolean) =>
	cn(
		isCorrect === true && checked && "!border-status-success !bg-status-success",
		isCorrect === true && !checked && "!border-status-success !bg-status-success-primary-bg",
		isCorrect === false && checked && "!border-status-error !bg-status-error",
	);

const getRowError = (question: StoredQuestion, chosen: string[], columnsCount: number, submitFailed: boolean) => {
	if (!chosen.length) return submitFailed && question.isRequired ? t("quiz.matrix.rows-required") : null;
	if (!question.multiple) return null;
	const min = question.minPerRow ?? 1;
	const max = question.maxPerRow ?? columnsCount;
	return chosen.length < min || chosen.length > max
		? t("quiz.matrix.per-row", { min: String(min), max: String(max) })
		: null;
};

const useMatrix = (questionId: string) => {
	const { question, visibility, disabled, submitFailed, replaceSelectedAnswers, setInputInvalid } = useQuestionsStore(
		(store) => ({
			question: store.questions[questionId],
			visibility: store.visibility,
			disabled: store.state.type !== "answering",
			submitFailed: store.focusState?.questionId === questionId && store.focusState.state === "error",
			replaceSelectedAnswers: store.replaceSelectedAnswers,
			setInputInvalid: store.setInputInvalid,
		}),
		shallow,
	);
	const rows = Object.values(question?.answers ?? {}).filter((row) => visibility.answers.has(row.id));
	const columns: MatrixColumn[] = [
		...(question?.columns ?? []),
		...(question?.notApplicable ? [{ id: MATRIX_NOT_APPLICABLE, title: t("quiz.matrix.not-applicable") }] : []),
	];

	const chosenIn = (rowId: string) => toColumnList(question?.selectedAnswers[rowId]);

	const toggle = (rowId: string, columnId: string) => {
		const chosen = chosenIn(rowId);
		const next = question.multiple
			? chosen.includes(columnId)
				? chosen.filter((id) => id !== columnId)
				: [...chosen, columnId]
			: columnId;
		const selected = { ...question.selectedAnswers, [rowId]: next };
		replaceSelectedAnswers(questionId, selected);
		setInputInvalid(
			questionId,
			rows.some((row) => {
				const list = toColumnList(selected[row.id]);
				return list.length > 0 && !!getRowError(question, list, columns.length, false);
			}),
		);
	};

	return { question, rows, columns, disabled, submitFailed, chosenIn, toggle };
};

const cellCorrectness = (question: StoredQuestion, rowId: string, columnId: string, chosen: string[]) => {
	const correct = question.correctValues?.[rowId];
	if (correct === undefined) return undefined;
	if (String(correct).split(",").includes(columnId)) return true;
	return chosen.includes(columnId) ? false : undefined;
};

interface RowControlsProps {
	row: Row;
	columns: MatrixColumn[];
	chosen: string[];
	multiple: boolean;
	disabled: boolean;
	correctness: (columnId: string) => boolean | undefined;
	error: string | null;
	onToggle: (columnId: string) => void;
}

const MatrixTableRow = ({
	row,
	columns,
	chosen,
	multiple,
	disabled,
	correctness,
	onToggle,
	error,
}: RowControlsProps) => {
	const cells = columns.map((column) => {
		const checked = chosen.includes(column.id);
		const label = `${row.title ?? ""}: ${column.title}`;
		return (
			<TableCell className="text-center" key={column.id}>
				{multiple ? (
					<Checkbox
						aria-label={label}
						checked={checked}
						className={correctnessClassName(correctness(column.id), checked)}
						disabled={disabled}
						onCheckedChange={() => onToggle(column.id)}
					/>
				) : (
					<RadioGroupItem
						aria-label={label}
						className={correctnessClassName(correctness(column.id), checked)}
						disabled={disabled}
						value={column.id}
					/>
				)}
			</TableCell>
		);
	});
	const content = (
		<TableRow className={cn(error && "bg-status-error-bg")}>
			<TableCell className="break-words text-primary-fg">
				{row.title}
				{error && <span className="block text-xs text-status-error">{error}</span>}
			</TableCell>
			{cells}
		</TableRow>
	);
	if (multiple) return content;
	return (
		<RadioGroup asChild className="table-row" onValueChange={onToggle} role="row" value={chosen[0] ?? ""}>
			{content}
		</RadioGroup>
	);
};

const MatrixCardRow = ({
	row,
	columns,
	chosen,
	multiple,
	disabled,
	correctness,
	onToggle,
	error,
}: RowControlsProps) => {
	const option = (column: MatrixColumn, control: ReactNode) => (
		<Label className="flex items-center gap-2 text-sm font-normal" key={column.id}>
			{control}
			{column.title}
		</Label>
	);
	const fill = (column: MatrixColumn) => correctnessClassName(correctness(column.id), chosen.includes(column.id));
	return (
		<fieldset
			className={cn(
				"m-0 flex flex-col gap-2 rounded-lg border border-secondary-border bg-secondary-bg p-3",
				error && "border-status-error-secondary-border",
			)}
		>
			<legend className="sr-only">{row.title}</legend>
			<span className="break-words text-primary-fg">{row.title}</span>
			{multiple ? (
				columns.map((column) =>
					option(
						column,
						<Checkbox
							checked={chosen.includes(column.id)}
							className={fill(column)}
							disabled={disabled}
							onCheckedChange={() => onToggle(column.id)}
						/>,
					),
				)
			) : (
				<RadioGroup onValueChange={onToggle} value={chosen[0] ?? ""}>
					{columns.map((column) =>
						option(
							column,
							<RadioGroupItem className={fill(column)} disabled={disabled} value={column.id} />,
						),
					)}
				</RadioGroup>
			)}
			{error && <span className="text-xs text-status-error">{error}</span>}
		</fieldset>
	);
};

export const MatrixQuestionInput = ({ questionId }: { questionId: string }) => {
	const { question, rows, columns, disabled, submitFailed, chosenIn, toggle } = useMatrix(questionId);
	if (!question) return null;

	const rowProps = (row: Row) => {
		const chosen = chosenIn(row.id);
		return {
			row,
			columns,
			chosen,
			multiple: !!question.multiple,
			disabled,
			correctness: (columnId: string) => cellCorrectness(question, row.id, columnId, chosen),
			onToggle: (columnId: string) => toggle(row.id, columnId),
			error: getRowError(question, chosen, columns.length, submitFailed),
		};
	};

	return (
		<div className="min-w-0">
			<Table className="hidden text-sm sm:table" containerClassName="hidden bg-secondary-bg sm:block">
				<TableHeader className="bg-secondary-bg">
					<TableRow>
						<TableHead />
						{columns.map((column) => (
							<TableHead
								className="break-words text-center font-normal text-muted"
								key={column.id}
								scope="col"
							>
								{column.title}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody className="bg-secondary-bg">
					{rows.map((row) => (
						<MatrixTableRow key={row.id} {...rowProps(row)} />
					))}
				</TableBody>
			</Table>
			<div className="flex flex-col gap-2 sm:hidden">
				{rows.map((row) => (
					<MatrixCardRow key={row.id} {...rowProps(row)} />
				))}
			</div>
		</div>
	);
};
