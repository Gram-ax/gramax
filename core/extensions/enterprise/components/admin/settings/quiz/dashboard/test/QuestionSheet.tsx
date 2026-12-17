import { cn } from "@core-ui/utils/cn";
import { SheetComponent } from "@ext/enterprise/components/admin/ui-kit/SheetComponent";
import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import { Checkbox } from "@ui-kit/Checkbox";
import { RadioGroup, RadioGroupItem } from "@ui-kit/RadioGroup";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ui-kit/Table";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useMemo, useState } from "react";
import { sequentialMix } from "../../analytics/heatScale";
import { FEW_DATA_BELOW } from "../../analytics/itemStats";
import type { FormAnswer, FormData, KeyOverride } from "../../analytics/types";
import { formatPercent } from "../format";
import { HeatCell } from "../survey/widgets/HeatCell";
import { Stat } from "../survey/widgets/Stat";
import { flagLabel } from "./flagText";
import { StructuredAnswers } from "./StructuredAnswers";
import type { KeyPreview, QuestionRow } from "./useTestDashboard";

const base = "enterprise.admin.quiz.dashboard.test.sheet";

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

type PreviewKey = (question: QuestionRow["question"], override: KeyOverride) => KeyPreview;

interface KeyTableProps {
	row: QuestionRow;
	selected: string[];
	onKeyChange: (override: KeyOverride | null) => void;
}

const KeyTable = ({ row, selected, onKeyChange }: KeyTableProps) => {
	const { question, stat, testKey } = row;
	const multiple = question.type === "many";
	const titles = new Map(question.answers.map((answer) => [answer.id, answer.title]));

	const choose = (answerIds: string[]) => {
		if (!answerIds.length) return;
		onKeyChange(sameSet(answerIds, testKey) ? null : { questionId: question.id, answerIds });
	};

	const table = (
		<Table className="table-fixed">
			<TableHeader>
				<TableRow>
					<TableHead className="w-10" />
					<TableHead>{t(`${base}.option`)}</TableHead>
					<TableHead className="w-28 text-right">{t(`${base}.all`)}</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{stat.options.map((option) => {
					const title = titles.get(option.answerId) ?? option.answerId;
					const isChosen = selected.includes(option.answerId);
					return (
						<TableRow key={option.answerId}>
							<TableCell>
								<span className="flex">
									{multiple ? (
										<Checkbox
											aria-label={title}
											checked={isChosen}
											onCheckedChange={(checked) =>
												choose(
													checked === true
														? [...selected, option.answerId]
														: selected.filter((id) => id !== option.answerId),
												)
											}
										/>
									) : (
										<RadioGroupItem aria-label={title} value={option.answerId} />
									)}
								</span>
							</TableCell>
							<TableCell>
								<span className="flex min-w-0 items-center gap-2">
									<TextOverflowTooltip>{title}</TextOverflowTooltip>
									{testKey.includes(option.answerId) && (
										<Badge className="shrink-0" focus="low" size="sm" status="success">
											{t(`${base}.key`)}
										</Badge>
									)}
								</span>
							</TableCell>
							<HeatCell align="right" mix={sequentialMix(option.share, 0, 1)}>
								{formatPercent(option.share)}
							</HeatCell>
						</TableRow>
					);
				})}
			</TableBody>
		</Table>
	);

	return multiple ? (
		table
	) : (
		<RadioGroup onValueChange={(next) => choose([next])} value={selected[0] ?? ""}>
			{table}
		</RadioGroup>
	);
};

interface KeyWhatIfProps {
	row: QuestionRow;
	passRate: number | null;
	previewKey: PreviewKey;
}

const Shift = ({ label, from, to }: { label: string; from: number | null; to: number | null }) => (
	<Stat label={label} value={`${formatPercent(from)} → ${formatPercent(to)}`} />
);

const KeyWhatIf = ({ row, passRate, previewKey }: KeyWhatIfProps) => {
	const [override, setOverride] = useState<KeyOverride | null>(null);
	const preview = useMemo(
		() => (override ? previewKey(row.question, override) : null),
		[override, previewKey, row.question],
	);

	return (
		<section className="flex flex-col gap-3">
			<h6 className="font-medium">{t(`${base}.what-if`)}</h6>
			<KeyTable onKeyChange={setOverride} row={row} selected={override?.answerIds ?? row.testKey} />
			<div className={cn("flex flex-wrap items-center gap-x-6 gap-y-2", !preview && "invisible")}>
				<Shift from={row.stat.n ? row.stat.p : null} label={t(`${base}.p`)} to={preview?.p ?? null} />
				<Shift
					from={passRate}
					label={t("enterprise.admin.quiz.dashboard.test.kpi.pass-rate")}
					to={preview?.passRate ?? null}
				/>
			</div>
		</section>
	);
};

interface QuestionSheetBodyProps {
	row: QuestionRow;
	data: FormData;
	answers: FormAnswer[];
	passRate: number | null;
	previewKey: PreviewKey;
}

const QuestionSheetBody = ({ row, data, answers, passRate, previewKey }: QuestionSheetBodyProps) => {
	const { stat } = row;
	return (
		<div className="flex flex-col gap-6">
			<div className="flex flex-wrap items-center gap-x-6 gap-y-2">
				<Stat label={t(`${base}.answered`)} value={String(stat.n)} />
				<Stat label={t(`${base}.p`)} value={formatPercent(stat.n ? stat.p : null)} />
				{stat.n < FEW_DATA_BELOW && (
					<Badge focus="low" size="sm" status="warning">
						{t("enterprise.admin.quiz.dashboard.card.few-data")}
					</Badge>
				)}
				{stat.flags.map((flag) => (
					<Badge focus="low" key={flag} size="sm" status={flag === "key" ? "error" : "warning"}>
						{flagLabel(flag)}
					</Badge>
				))}
			</div>
			{row.canRecalc && stat.options.length > 0 ? (
				<KeyWhatIf passRate={passRate} previewKey={previewKey} row={row} />
			) : (
				<StructuredAnswers answers={answers} data={data} question={row.question} />
			)}
		</div>
	);
};

interface QuestionSheetProps {
	row: QuestionRow | null;
	data: FormData;
	answers: FormAnswer[];
	isOpen: boolean;
	passRate: number | null;
	previewKey: PreviewKey;
	onClose: () => void;
}

export const QuestionSheet = ({ row, data, answers, isOpen, passRate, previewKey, onClose }: QuestionSheetProps) => (
	<SheetComponent
		isOpen={isOpen}
		onOpenChange={(open) => !open && onClose()}
		sheetContent={
			row && (
				<QuestionSheetBody
					answers={answers}
					data={data}
					key={row.question.id}
					passRate={passRate}
					previewKey={previewKey}
					row={row}
				/>
			)
		}
		showCloseButton
		title={row?.question.title}
	/>
);
