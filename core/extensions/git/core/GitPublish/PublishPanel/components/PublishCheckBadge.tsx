import Icon from "@components/Atoms/Icon";
import { useHoverPopover } from "@ext/git/core/Diff/logic/hooks/useHoverPopover";
import type { ArticleProblem } from "@ext/git/core/GitPublish/articleCheck/articleCheck";
import { getGroupName, getGroupRule } from "@ext/healthcheck/logic/groupLabels";
import t from "@ext/localization/locale/translate";
import { Popover, PopoverAnchor, PopoverContent } from "@ui-kit/Popover";

export const LevelIcon = ({ isError, className }: { isError: boolean; className?: string }) => (
	<Icon
		className={`!pl-0 ${isError ? "text-status-error-fg" : "text-status-warning-fg"} ${className ?? ""}`}
		code={isError ? "circle-x" : "triangle-alert"}
	/>
);

type LevelMarksProps = { errors: number; warnings: number; errorsLabel?: string; warningsLabel?: string };

/** A summary mark reads as one image with its label, like the change counters next to it; a row's mark has none. */
const labelled = (label?: string) => (label ? { role: "img", "aria-label": label } : {});

/** «⊗ 1 △ 2»: a mark per level that has anything, the same in a file row and in the check summary. */
export const LevelMarks = ({ errors, warnings, errorsLabel, warningsLabel }: LevelMarksProps) => (
	<>
		{errors > 0 && (
			<span className="flex items-center gap-0.5 !pl-0" {...labelled(errorsLabel)}>
				<LevelIcon isError />
				{errors}
			</span>
		)}
		{warnings > 0 && (
			<span className="flex items-center gap-0.5 !pl-0" {...labelled(warningsLabel)}>
				<LevelIcon isError={false} />
				{warnings}
			</span>
		)}
	</>
);

/** What a problem points at: the broken link, the missing file. The title check has nothing to point at. */
const getDetail = ({ group, value, hint }: ArticleProblem) => {
	if (group === "title") return null;
	return hint ? `${value}: ${hint}` : value;
};

/** Each rule once, with what broke it: two broken links are one «Ссылки» with a list of two. */
const groupByRule = (problems: ArticleProblem[]) => {
	const rules = new Map<ArticleProblem["group"], string[]>();
	for (const problem of problems) {
		const details = rules.get(problem.group) ?? [];
		const detail = getDetail(problem);
		if (detail) details.push(detail);
		rules.set(problem.group, details);
	}
	return [...rules];
};

/**
 * «Название. У статьи должно быть название»: the level's icon and the check's name in its colour, then the rule. The
 * icon is the text's size and stands in the same column as the heart of the title above.
 */
const RuleItem = ({
	group,
	details,
	isError,
}: {
	group: ArticleProblem["group"];
	details: string[];
	isError: boolean;
}) => (
	<li className="m-0 grid grid-cols-[14px_minmax(0,1fr)] gap-x-2">
		<span className="flex h-5 items-center text-sm">
			<LevelIcon isError={isError} />
		</span>
		<span className="text-sm leading-5">
			<span className={`font-medium ${isError ? "text-status-error-fg" : "text-status-warning-fg"}`}>
				{getGroupName(group)}.
			</span>{" "}
			<span className="text-muted">{getGroupRule(group)}</span>
		</span>
		{details.length === 1 && (
			<span className="col-start-2 mt-1 break-all text-xs text-primary-fg">{details[0]}</span>
		)}
		{details.length > 1 && (
			<ul className="col-start-2 m-0 mt-1 list-disc pl-4 text-xs leading-4 text-primary-fg">
				{details.map((detail, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: one result is never reordered in place
					<li className="m-0 break-all" key={index}>
						{detail}
					</li>
				))}
			</ul>
		)}
	</li>
);

/**
 * A file row's problems, left of its line counts: one pill with the error check's heart, a red circle-x with the count
 * of errors and a yellow triangle with the count of warnings, each only when there are any. The popover is the error
 * check of this article: its errors first, then its warnings.
 */
export const PublishCheckBadge = ({ problems }: { problems?: ArticleProblem[] }) => {
	const hover = useHoverPopover();
	if (!problems?.length) return null;
	const errors = problems.filter((problem) => problem.level === "error");
	const warnings = problems.filter((problem) => problem.level !== "error");

	return (
		<Popover onOpenChange={hover.setOpen} open={hover.open}>
			<PopoverAnchor asChild>
				<button
					aria-label={t("git.publish.check.problems", { count: problems.length })}
					// hovered like the ui-kit checkbox: a darker border and a soft shadow; a grey fill would melt into the
					// hovered row behind it. It stays so while its popover is open.
					className={`ml-1.5 flex h-[22px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border bg-secondary-bg px-[7px] text-xs tabular-nums transition-[border-color,box-shadow] hover:border-muted hover:shadow-soft-base ${
						hover.open ? "border-muted shadow-soft-base" : "border-secondary-border"
					}`}
					data-testid="publish-check-badge"
					onClick={(event) => {
						// the row opens the article on click; the mark only shows its problems
						event.stopPropagation();
						hover.setOpen(!hover.open);
					}}
					type="button"
					{...hover.triggerProps}
				>
					<Icon className="!pl-0 text-muted" code="heart-pulse" />
					<LevelMarks errors={errors.length} warnings={warnings.length} />
				</button>
			</PopoverAnchor>
			<PopoverContent
				align="end"
				className="flex w-[300px] flex-col gap-3 p-3 leading-4"
				data-testid="publish-check-popover"
				{...hover.contentProps}
			>
				<h4 className="m-0 grid grid-cols-[14px_minmax(0,1fr)] items-center gap-x-2 text-sm font-medium leading-5 text-primary-fg">
					<Icon className="!pl-0 text-muted" code="heart-pulse" />
					{t("healthcheck")}
				</h4>
				<ul className="m-0 flex flex-col gap-3 p-0">
					{groupByRule(errors).map(([group, details]) => (
						<RuleItem details={details} group={group} isError key={group} />
					))}
					{groupByRule(warnings).map(([group, details]) => (
						<RuleItem details={details} group={group} isError={false} key={group} />
					))}
				</ul>
			</PopoverContent>
		</Popover>
	);
};
