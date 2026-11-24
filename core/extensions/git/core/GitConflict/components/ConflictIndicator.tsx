import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

/** The mark an article wears wherever it is listed while it holds a conflict. */
export const ConflictIndicator = ({ side = "right" }: { side?: "top" | "right" | "bottom" | "left" }) => {
	const label = t("git.publish.article-has-conflicts");

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span
					aria-label={label}
					className="flex size-4 shrink-0 items-center justify-center text-status-warning-fg"
					role="img"
				>
					<Icon icon="triangle-alert" size="sm" />
				</span>
			</TooltipTrigger>
			<TooltipContent side={side}>{label}</TooltipContent>
		</Tooltip>
	);
};

export default ConflictIndicator;
