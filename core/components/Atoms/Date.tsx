import type { TooltipDelayTier } from "@core-ui/timings";
import DateUtils, { type DateType } from "@core-ui/utils/dateUtils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

interface DateProps {
	date: DateType;
	tooltipDelay?: TooltipDelayTier;
	className?: string;
	/** «20.10» instead of the relative time. */
	short?: boolean;
}

const Date = ({ date, className, tooltipDelay, short }: DateProps) => {
	const relativeDate = short
		? DateUtils.formatDate(date, { day: "2-digit", month: "2-digit" })
		: DateUtils.getRelativeDateTime(date);
	const dateViewModel = DateUtils.getDateViewModel(date);
	return (
		<Tooltip delay={tooltipDelay}>
			<TooltipTrigger asChild>
				<span className={className}>{relativeDate}</span>
			</TooltipTrigger>
			<TooltipContent>{dateViewModel}</TooltipContent>
		</Tooltip>
	);
};

export default Date;
