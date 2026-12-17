import Date from "@components/Atoms/Date";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import { IconButton } from "@ui-kit/Button";
import { Counter } from "@ui-kit/Counter";
import { Icon } from "@ui-kit/Icon";
import { TableCell, TableRow } from "@ui-kit/Table";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import type { QuizFormSummary, QuizFormVersionSummary } from "../types/QuizComponentTypes";
import type { QuizFormRowItem } from "./formRows";

const EMPTY = "—";
const CELL = "h-10 py-0 whitespace-nowrap";
const NUMBER_CELL = cn(CELL, "text-right tabular-nums");

const share = (value: number) => `${Math.round(value * 100)}%`;

type Stats = Pick<QuizFormSummary | QuizFormVersionSummary, "answers" | "participants" | "passRate" | "lastAnswerAt">;

const Result = ({ mode, stats }: { mode: QuizFormSummary["mode"]; stats: Stats & { avgScore?: number } }) => {
	if (mode !== "test" || stats.passRate === undefined) return <span className="text-muted">{EMPTY}</span>;
	const passed = t("enterprise.admin.quiz.forms.result.passed", { share: share(stats.passRate) });
	if (stats.avgScore === undefined) return <span>{passed}</span>;
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span className="cursor-default">{passed}</span>
			</TooltipTrigger>
			<TooltipContent>
				{t("enterprise.admin.quiz.forms.result.average", { share: share(stats.avgScore) })}
			</TooltipContent>
		</Tooltip>
	);
};

interface StatCellsProps {
	mode: QuizFormSummary["mode"];
	questionsCount: number;
	stats: Stats & { avgScore?: number };
	mutedQuestions?: boolean;
}

const StatCells = ({ mode, questionsCount, stats, mutedQuestions }: StatCellsProps) => (
	<>
		<TableCell className={cn(NUMBER_CELL, mutedQuestions && "text-muted")}>{questionsCount}</TableCell>
		<TableCell className={NUMBER_CELL}>{stats.answers}</TableCell>
		<TableCell className={NUMBER_CELL}>{stats.participants}</TableCell>
		<TableCell className={CELL}>
			<Result mode={mode} stats={stats} />
		</TableCell>
		<TableCell className={CELL}>{stats.lastAnswerAt ? <Date date={stats.lastAnswerAt} /> : EMPTY}</TableCell>
		<TableCell className={cn(CELL, "w-8 px-0 text-center text-muted")}>
			<Icon icon="chevron-right" />
		</TableCell>
	</>
);

const VersionsCount = ({ count }: { count: number }) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<span className="cursor-default">
				<Counter className="rounded-full" size="xs" variant="secondary">
					{count}
				</Counter>
			</span>
		</TooltipTrigger>
		<TooltipContent>{t("enterprise.admin.quiz.forms.version.count", { n: count })}</TooltipContent>
	</Tooltip>
);

const TreeBranch = ({ last }: { last: boolean }) => (
	<span aria-hidden className="pointer-events-none absolute inset-0">
		{last ? (
			<span className="absolute -top-px bottom-1/2 left-5 w-5 rounded-bl-md border-b border-l border-primary-border" />
		) : (
			<>
				<span className="absolute -top-px bottom-0 left-5 border-l border-primary-border" />
				<span className="absolute left-5 top-1/2 w-5 border-t border-primary-border" />
			</>
		)}
	</span>
);

const TitleCell = ({ children }: { children: ReactNode }) => (
	<TableCell className={cn(CELL, "w-full max-w-0")}>
		<div className="flex items-center gap-2 min-w-0">{children}</div>
	</TableCell>
);

interface QuizFormRowProps {
	item: QuizFormRowItem;
	onToggle: (articleId: number) => void;
	onOpen: (articleId: number, version: string | null) => void;
}

const FormRow = ({
	item,
	onToggle,
	onOpen,
}: QuizFormRowProps & { item: Extract<QuizFormRowItem, { kind: "form" }> }) => {
	const { form, expanded } = item;
	const hasVersions = form.versions.length > 1;
	return (
		<TableRow className="cursor-pointer" onClick={() => onOpen(form.articleId, null)}>
			<TableCell className={cn(CELL, "w-10 p-0")}>
				<div className="flex size-10 items-center justify-center">
					{hasVersions && (
						<IconButton
							aria-expanded={expanded}
							aria-label={t("enterprise.admin.quiz.forms.toggle-versions")}
							icon="chevron-right"
							iconClassName={cn(
								"transition-transform motion-reduce:transition-none",
								expanded && "rotate-90",
							)}
							onClick={(event) => {
								event.stopPropagation();
								onToggle(form.articleId);
							}}
							size="sm"
							variant="text"
						/>
					)}
				</div>
			</TableCell>
			<TitleCell>
				<button className="flex items-center min-w-0 text-left font-medium" type="button">
					<TextOverflowTooltip>{form.title}</TextOverflowTooltip>
				</button>
				{hasVersions && <VersionsCount count={form.versions.length} />}
			</TitleCell>
			<TableCell className={CELL}>
				{form.mode === "survey"
					? t("enterprise.admin.quiz.forms.type-survey")
					: t("enterprise.admin.quiz.forms.type-test")}
			</TableCell>
			<StatCells mode={form.mode} questionsCount={form.questionsCount} stats={form} />
		</TableRow>
	);
};

const VersionRow = ({ item, onOpen }: QuizFormRowProps & { item: Extract<QuizFormRowItem, { kind: "version" }> }) => {
	const { form, version, number, current, periodEnd } = item;
	return (
		<TableRow
			className="cursor-pointer animate-in fade-in-0 duration-150 motion-reduce:animate-none"
			onClick={() => onOpen(form.articleId, version.hash)}
		>
			<TableCell className={cn(CELL, "relative w-10 p-0")}>
				<TreeBranch last={number === 1} />
			</TableCell>
			<TableCell className={cn(CELL, "w-full max-w-0")}>
				<div className="flex items-center gap-2 min-w-0">
					<button className="flex min-w-0 items-center gap-2 text-left" type="button">
						<span className="shrink-0 whitespace-nowrap font-medium">
							{t("enterprise.admin.quiz.forms.version.label")}{" "}
							<Date date={version.firstAnswerAt} short showTime />
						</span>
						{current && (
							<Badge className="shrink-0 whitespace-nowrap" focus="low" size="sm">
								{t("enterprise.admin.quiz.forms.version.current")}
							</Badge>
						)}
						{periodEnd && (
							<span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-muted">
								<span>— {t("enterprise.admin.quiz.forms.version.to")}</span>
								<Date date={periodEnd} short />
							</span>
						)}
					</button>
				</div>
			</TableCell>
			<TableCell className={CELL} />
			<StatCells mode={form.mode} mutedQuestions questionsCount={version.questionsCount} stats={version} />
		</TableRow>
	);
};

export const QuizFormRow = (props: QuizFormRowProps) =>
	props.item.kind === "form" ? <FormRow {...props} item={props.item} /> : <VersionRow {...props} item={props.item} />;
