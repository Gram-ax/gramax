import type { ArticleCheckSummary } from "@ext/git/core/GitPublish/articleCheck/articleCheck";
import type { ArticleCheckState } from "@ext/git/core/GitPublish/articleCheck/usePublishArticleCheck";
import UiLanguage from "@ext/localization/core/model/Language";
import t, { getCurrentLanguage, pluralize, type TranslationKey } from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { LevelMarks } from "./PublishCheckBadge";

type Noun = "errors" | "warnings" | "articles" | "checked";

/** «2 ошибки», «2 errors»: `pluralize` knows only Russian forms, English takes one or many. */
export const countLabel = (count: number, noun: Noun) => {
	const form = (name: "one" | "few" | "many") => t(`git.publish.check.${noun}-${name}` as TranslationKey);
	if (getCurrentLanguage() === UiLanguage.ru)
		return pluralize(count, { one: form("one"), few: form("few"), many: form("many") });
	return `${count} ${count === 1 ? form("one") : form("many")}`;
};

export const articlesLabel = (count: number) => countLabel(count, "articles");

type PublishCheckStatusProps = {
	state: ArticleCheckState;
	summary: ArticleCheckSummary;
	checkedCount: number;
	onCheckWholeCatalog: () => void;
};

/** A state that needs no words: one icon with its meaning for screen readers; the line's tooltip says what a click does. */
const StateIcon = ({ label, icon, className }: { label: string; icon: string; className: string }) => (
	<span aria-label={label} className="flex items-center" role="img">
		<Icon className={`text-sm ${className}`} icon={icon} size="em" />
	</span>
);

const Result = ({ state, summary, checkedCount }: Omit<PublishCheckStatusProps, "onCheckWholeCatalog">) => {
	const quiet = "flex min-w-0 items-center gap-1 text-xs text-muted";

	if (state === "checking")
		return (
			<StateIcon
				className="animate-spin text-muted"
				icon="loader-circle"
				label={t("git.publish.check.checking", { articles: countLabel(checkedCount, "checked") })}
			/>
		);

	if (state === "failed")
		return (
			<span className={`${quiet} text-status-warning-fg`}>
				<Icon icon="circle-alert" size="em" />
				{t("git.publish.check.failed")}
			</span>
		);

	// nothing found needs no words: a green tick, «No errors» on hover
	if (!summary.errors && !summary.warnings)
		return <StateIcon className="text-status-success-fg" icon="check" label={t("git.publish.check.ok")} />;

	return (
		<LevelMarks
			errors={summary.errors}
			errorsLabel={t("git.publish.check.summary", {
				errors: countLabel(summary.errors, "errors"),
				articles: articlesLabel(summary.errorArticles),
			})}
			warnings={summary.warnings}
			warningsLabel={countLabel(summary.warnings, "warnings")}
		/>
	);
};

/**
 * The error check of the publish panel: one quiet line next to the publish button it can block, right above the
 * message box or the button, its title as large as a file name. The whole line is a button, hovered like the file
 * rows above it, that opens the check of the whole catalog. On the right one icon for the state: a spinner, a green
 * tick, or the marks of the file rows; a failed check alone says so in words.
 */
export const PublishCheckStatus = ({ onCheckWholeCatalog, ...result }: PublishCheckStatusProps) => (
	<div className="-mx-1" data-testid="publish-article-check" role="status">
		<Tooltip>
			<TooltipTrigger asChild>
				<button
					className="flex h-9 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-xs tabular-nums hover:bg-primary-bg-hover"
					onClick={onCheckWholeCatalog}
					type="button"
				>
					<Icon className="shrink-0 text-sm text-muted" icon="heart-pulse" size="em" />
					<span className="truncate text-sm text-primary-fg">{t("healthcheck")}</span>
					<span className="ml-auto flex shrink-0 items-center gap-2">
						<Result {...result} />
					</span>
				</button>
			</TooltipTrigger>
			<TooltipContent>{t("git.publish.check.whole-catalog")}</TooltipContent>
		</Tooltip>
	</div>
);
