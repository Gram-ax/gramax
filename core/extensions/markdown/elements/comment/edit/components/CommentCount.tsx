import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

interface VersionControlCommentCountProps {
	count: number;
	className?: string;
	tooltip?: boolean;
}

const VersionControlCommentCount = ({ count, className, tooltip = true }: VersionControlCommentCountProps) => {
	if (typeof count !== "number" || count <= 0) return null;

	const baseItem = (
		<div className={cn("relative inline-flex !w-auto justify-center ml-[var(--distance-i-span)]", className)}>
			<Icon
				className="text-[1.2em] text-[var(--color-text-accent)] fill-[var(--color-text-accent)]"
				icon="message-square"
				size="em"
			/>
			<div className="absolute text-[8px] font-bold leading-[13.5px] text-[var(--color-text-count)]">{count}</div>
		</div>
	);

	if (!tooltip) return baseItem;

	return (
		<Tooltip>
			<TooltipTrigger asChild>{baseItem}</TooltipTrigger>
			<TooltipContent>
				<span>{t("numbero-of-unsolved-comments")}</span>
			</TooltipContent>
		</Tooltip>
	);
};

export default VersionControlCommentCount;
