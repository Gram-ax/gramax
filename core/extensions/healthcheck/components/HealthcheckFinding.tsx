import resolveModule from "@app/resolveModule/frontend";
import Link from "@components/Atoms/Link";
import Url from "@core-ui/ApiServices/Types/Url";
import IsReadOnlyHOC from "@core-ui/HigherOrderComponent/IsReadOnlyHOC";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import type { ArticleFindings } from "@ext/healthcheck/logic/groupFindingsByArticle";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { InlineCode } from "@ui-kit/InlineCode";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

const OpenInNewWindow = ({ editorLink }: { editorLink: string }) => {
	const { isTauri } = usePlatform();
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<a
					aria-label={t("open-in-new-window")}
					className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-primary-bg-hover hover:text-primary-fg"
					href={editorLink}
					onClick={(ev) => {
						if (!isTauri) return;
						ev.preventDefault();
						resolveModule("openWindowWithUrl")(editorLink);
					}}
					rel="noreferrer"
					target="_blank"
				>
					<Icon icon="external-link" size="sm" />
				</a>
			</TooltipTrigger>
			<TooltipContent>{t("open-in-new-window")}</TooltipContent>
		</Tooltip>
	);
};

interface HealthcheckFindingProps {
	article: ArticleFindings;
	breadcrumb: string[];
	onGoToArticle: () => void;
}

/** One article per row, all of it a link to the article: its title and sections, then everything the rule found there. */
const HealthcheckFinding = ({ article, breadcrumb, onGoToArticle }: HealthcheckFindingProps) => (
	<li className="flex items-start gap-4 border-b border-secondary-border px-3 py-1.5 text-sm hover:bg-secondary-bg-hover">
		<Link
			className="group grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,36%)] items-start gap-x-4 text-primary-fg !no-underline"
			href={Url.from({ pathname: article.logicPath })}
			onClick={onGoToArticle}
		>
			<div className="flex min-h-7 min-w-0 items-center gap-2">
				<TextOverflowTooltip className="block max-w-full shrink-0 font-medium group-hover:underline">
					{article.title}
				</TextOverflowTooltip>
				{breadcrumb.length > 0 && (
					<TextOverflowTooltip className="min-w-0 text-xs text-muted">
						{breadcrumb.join(" / ")}
					</TextOverflowTooltip>
				)}
			</div>
			<ul className="m-0 flex min-w-0 list-none flex-col items-start gap-1 p-0">
				{article.values.map(({ value, hint }, idx) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: an article can hold the same broken link twice
					<li className="flex min-h-7 items-center gap-2" key={`${value}-${hint ?? ""}-${idx}`}>
						<InlineCode>{value}</InlineCode>
						{hint && <span className="text-muted">{hint}</span>}
					</li>
				))}
			</ul>
		</Link>
		<IsReadOnlyHOC>
			<OpenInNewWindow editorLink={article.editorLink} />
		</IsReadOnlyHOC>
	</li>
);

export default HealthcheckFinding;
