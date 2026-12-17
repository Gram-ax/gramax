import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Card } from "@ui-kit/Card";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { formatInt, formatPercent } from "../format";
import { flagLabel } from "./flagText";
import type { QuestionRow, UnscoredRow } from "./useTestDashboard";

const base = "enterprise.admin.quiz.dashboard.test.questions";

type Severity = "error" | "warning" | "none";

const severityOf = (row: QuestionRow): Severity =>
	row.stat.flags.includes("key") ? "error" : row.stat.flags.length ? "warning" : "none";

const BAR_TONE: Record<Severity, string> = {
	error: "bg-status-error",
	warning: "bg-status-warning",
	none: "bg-primary-border",
};

const NumberBadge = ({ value }: { value: number }) => (
	<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-bg-hover text-xs font-medium">
		{value}
	</span>
);

const QuestionLine = ({ row, onOpen }: { row: QuestionRow; onOpen: (id: string) => void }) => {
	const severity = severityOf(row);
	const share = row.stat.n ? row.stat.p : null;
	const remarks = row.stat.flags.map((flag) => flagLabel(flag)).join(", ");
	return (
		<button
			className="-mx-2 flex min-w-0 items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-secondary-bg-hover motion-reduce:transition-none"
			onClick={() => onOpen(row.question.id)}
			type="button"
		>
			<NumberBadge value={row.number} />
			<span className="min-w-0 flex-1 text-sm">
				<TextOverflowTooltip>{row.question.title}</TextOverflowTooltip>
			</span>
			<span className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-primary-bg-hover">
				<span
					className={cn("block h-full rounded-full", BAR_TONE[severity])}
					style={{ width: `${Math.round((share ?? 0) * 100)}%` }}
				/>
			</span>
			<span className="w-10 shrink-0 text-right text-sm tabular-nums">{formatPercent(share)}</span>
			{remarks && <span className="sr-only">{remarks}</span>}
			<span className="flex size-4 shrink-0 items-center justify-center">
				{severity !== "none" && (
					<Tooltip>
						<TooltipTrigger asChild>
							<span className="inline-flex">
								<Icon
									className={severity === "error" ? "text-status-error" : "text-status-warning"}
									icon={severity === "error" ? "octagon-alert" : "triangle-alert"}
									size="sm"
								/>
							</span>
						</TooltipTrigger>
						<TooltipContent className="font-sans font-normal">{remarks}</TooltipContent>
					</Tooltip>
				)}
			</span>
		</button>
	);
};

interface QuestionsCardProps {
	rows: QuestionRow[];
	unscored: UnscoredRow[];
	onOpen: (questionId: string) => void;
}

export const QuestionsCard = ({ rows, unscored, onOpen }: QuestionsCardProps) => {
	return (
		<Card className="flex min-w-0 flex-col gap-4 p-6">
			<h6 className="font-medium">{t(`${base}.title`)}</h6>
			<div className="flex flex-col">
				{rows.map((row) => (
					<QuestionLine key={row.question.id} onOpen={onOpen} row={row} />
				))}
			</div>
			{unscored.length > 0 && (
				<div className="flex flex-col gap-1 border-t border-secondary-border pt-3">
					<span className="flex items-center justify-between text-xs text-muted">
						<span>{t(`${base}.unscored`)}</span>
						<span>{t(`${base}.unscored-answers`)}</span>
					</span>
					{unscored.map((item) => (
						<span className="flex min-w-0 items-center gap-3 py-1.5" key={item.question.id}>
							<NumberBadge value={item.number} />
							<span className="min-w-0 flex-1 text-sm">
								<TextOverflowTooltip>{item.question.title}</TextOverflowTooltip>
							</span>
							<span className="shrink-0 text-xs text-muted">
								{t(`enterprise.admin.quiz.dashboard.card.type.${item.question.type}`)}
							</span>
							<span className="w-10 shrink-0 text-right text-sm tabular-nums">
								{formatInt(item.answered)}
							</span>
						</span>
					))}
				</div>
			)}
			<div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
				<span className="flex items-center gap-1.5">
					<Icon className="text-status-error" icon="octagon-alert" size="sm" />
					{t(`${base}.legend-key`)}
				</span>
				<span className="flex items-center gap-1.5">
					<Icon className="text-status-warning" icon="triangle-alert" size="sm" />
					{t(`${base}.legend-weak`)}
				</span>
			</div>
		</Card>
	);
};
