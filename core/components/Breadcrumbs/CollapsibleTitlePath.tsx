import useBreadcrumbCollapse from "@core-ui/hooks/useBreadcrumbCollapse";
import { cn } from "@core-ui/utils/cn";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { Fragment } from "react";

const PATH_SEPARATOR = " / ";

interface CollapsibleTitlePathProps {
	titles: string[];
	className?: string;
}

const Separator = () => (
	<li aria-hidden className="shrink-0 whitespace-pre">
		{PATH_SEPARATOR}
	</li>
);

/** A path of plain titles that keeps its first and last ones and folds the middle ones into «…» to fit. */
const CollapsibleTitlePath = ({ titles, className }: CollapsibleTitlePathProps) => {
	const fullPath = titles.join(PATH_SEPARATOR);
	const { listRef, collapsed, isFullyCollapsed } = useBreadcrumbCollapse(titles.length, fullPath);
	const [first, ...rest] = titles;
	const placedRest = rest.map((title, place) => ({ title, place }));
	const itemClassName = cn("min-w-0", !isFullyCollapsed && "shrink-0");

	return (
		<ol
			className={cn("m-0 flex w-full min-w-0 list-none flex-nowrap overflow-hidden p-0", className)}
			ref={listRef}
		>
			<li className={itemClassName}>
				<TextOverflowTooltip className="block">{first}</TextOverflowTooltip>
			</li>
			{collapsed > 0 && (
				<>
					<Separator />
					<li className="shrink-0">
						<Tooltip>
							<TooltipTrigger asChild>
								<span aria-hidden>…</span>
							</TooltipTrigger>
							<TooltipContent>{fullPath}</TooltipContent>
						</Tooltip>
						<span className="sr-only">{rest.slice(0, collapsed).join(PATH_SEPARATOR)}</span>
					</li>
				</>
			)}
			{placedRest.slice(collapsed).map(({ title, place }) => (
				// Titles of sections may repeat, their place in the path may not.
				<Fragment key={place}>
					<Separator />
					<li className={itemClassName}>
						<TextOverflowTooltip className="block">{title}</TextOverflowTooltip>
					</li>
				</Fragment>
			))}
		</ol>
	);
};

export default CollapsibleTitlePath;
