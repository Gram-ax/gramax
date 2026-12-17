import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ui-kit/Table";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useMemo, useState } from "react";
import { type CompareRow, compareTable, compareWeeksTable, defaultCompareQuestion } from "../../analytics/compareTable";
import { maxOf, minOf } from "../../analytics/extent";
import { sequentialMix } from "../../analytics/heatScale";
import type { LineGroup } from "../../analytics/lineGroups";
import { weekBlocks } from "../../analytics/series";
import type { FormAnswer, FormData } from "../../analytics/types";
import type { QuizStoredQuestion } from "../../types/QuizComponentTypes";
import { DashboardSection } from "../DashboardSection";
import { formatDayRange, formatInt, formatPercent } from "../format";
import { groupColor, groupTitle } from "./lineGroupView";
import { QuestionSelect } from "./QuestionSelect";
import { numberedOptions, questionNumberOf } from "./questionOptions";
import { HeatCell } from "./widgets/HeatCell";

interface SurveyCompareTableProps {
	data: FormData;
	answers: FormAnswer[];
	lineQuestion: QuizStoredQuestion | null;
	groups: LineGroup[];
	choiceQuestions: QuizStoredQuestion[];
	selected: ReadonlySet<string>;
	onToggle: (questionId: string, answerId: string) => void;
}

type RowView = {
	row: CompareRow;
	label: string;
	color: string | null;
	isSelected: boolean;
	onSelect: (() => void) | null;
};

const base = "enterprise.admin.quiz.dashboard.cross";

interface CellsProps {
	row: CompareRow;
	columnIds: string[];
	range?: { low: number; high: number };
}

const Cells = ({ row, columnIds, range }: CellsProps) =>
	row.cells.map((cell, index) => {
		const key = columnIds[index];
		if (!cell)
			return (
				<TableCell className="text-right text-muted" key={key}>
					—
				</TableCell>
			);
		return (
			<HeatCell align="right" key={key} mix={range ? sequentialMix(cell.share, range.low, range.high) : 0}>
				{formatPercent(cell.share)}
			</HeatCell>
		);
	});

const RowLabel = ({ view }: { view: RowView }) => {
	const content = (
		<>
			{view.color && <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: view.color }} />}
			<TextOverflowTooltip className="min-w-0">{view.label}</TextOverflowTooltip>
		</>
	);
	if (!view.onSelect) return <span className="flex items-center gap-2">{content}</span>;
	return (
		<button
			aria-pressed={view.isSelected}
			className="flex w-full items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary-border"
			type="button"
		>
			{content}
		</button>
	);
};

export const SurveyCompareTable = ({
	data,
	answers,
	lineQuestion,
	groups,
	choiceQuestions,
	selected,
	onToggle,
}: SurveyCompareTableProps) => {
	const candidates = useMemo(
		() => choiceQuestions.filter((q) => q.id !== lineQuestion?.id),
		[choiceQuestions, lineQuestion],
	);
	const [columnId, setColumnId] = useState<string | null>(null);
	const columnQuestion = candidates.find((q) => q.id === columnId) ?? defaultCompareQuestion(candidates);
	const numberOf = questionNumberOf(data);

	const table = useMemo(() => {
		if (!columnQuestion) return null;
		if (lineQuestion) return compareTable(answers, lineQuestion.id, groups, columnQuestion);
		if (!answers.length) return null;
		const times = answers.map((answer) => answer.createdAt.getTime());
		const weeks = weekBlocks({ from: new Date(minOf(times)), to: new Date(maxOf(times)) });
		return compareWeeksTable(answers, weeks, columnQuestion);
	}, [answers, lineQuestion, groups, columnQuestion]);

	if (!columnQuestion || !table) return null;

	const rows: RowView[] = table.rows.map((row, index) => {
		if (lineQuestion) {
			const group = groups[index];
			const optionId = group.kind === "option" ? group.optionIds[0] : null;
			return {
				row,
				label: groupTitle(group),
				color: groupColor(group, index),
				isSelected: optionId !== null && selected.has(optionId),
				onSelect: optionId === null ? null : () => onToggle(lineQuestion.id, optionId),
			};
		}
		const [from, to] = row.key.split("..");
		return {
			row,
			label: formatDayRange(from, to),
			color: null,
			isSelected: false,
			onSelect: null,
		};
	});
	const columnIds = table.columns.map((column) => column.id);
	const shares = table.rows.flatMap((row) => row.cells.flatMap((cell) => (cell ? [cell.share] : [])));
	const range = { low: minOf(shares), high: maxOf(shares) };

	return (
		<DashboardSection
			title={t(`${base}.title`)}
			tools={
				<QuestionSelect
					label={t(`${base}.columns`)}
					onChange={setColumnId}
					options={numberedOptions(candidates, (question) => numberOf(question.id))}
					value={columnQuestion.id}
				/>
			}
		>
			<Table className="table-fixed" containerClassName="overflow-auto">
				<TableHeader>
					<TableRow>
						<TableHead className="w-56 whitespace-nowrap">
							{lineQuestion ? t(`${base}.row-head`, { n: numberOf(lineQuestion.id) }) : t(`${base}.week`)}
						</TableHead>
						<TableHead className="w-28 whitespace-nowrap text-right">{t(`${base}.answers`)}</TableHead>
						<TableHead className="w-24 whitespace-nowrap text-right">{t(`${base}.share`)}</TableHead>
						{table.columns.map((column) => (
							<TableHead className="max-w-48 text-right" key={column.id}>
								<TextOverflowTooltip>{column.title}</TextOverflowTooltip>
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.map((view) => (
						<TableRow
							className={cn(view.onSelect && "cursor-pointer", view.isSelected && "bg-primary-bg")}
							key={view.row.key}
							onClick={view.onSelect ?? undefined}
						>
							<TableCell>
								<RowLabel view={view} />
							</TableCell>
							<TableCell className="text-right tabular-nums">{formatInt(view.row.answers)}</TableCell>
							<TableCell className="text-right tabular-nums">{formatPercent(view.row.share)}</TableCell>
							<Cells columnIds={columnIds} range={range} row={view.row} />
						</TableRow>
					))}
					<TableRow className="font-semibold">
						<TableCell>{t(`${base}.total`)}</TableCell>
						<TableCell className="text-right tabular-nums">{formatInt(table.total.answers)}</TableCell>
						<TableCell className="text-right tabular-nums">100%</TableCell>
						<Cells columnIds={columnIds} row={table.total} />
					</TableRow>
				</TableBody>
			</Table>
		</DashboardSection>
	);
};
