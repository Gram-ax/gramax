import type { TooltipDelayTier } from "@core-ui/timings";
import DateUtils, { type DateType } from "@core-ui/utils/dateUtils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

interface DateProps {
	date: DateType;
	tooltipDelay?: TooltipDelayTier;
	tooltipLabel?: string;
	className?: string;
	/** «20.10» instead of the relative time. */
	short?: boolean;
	showTime?: boolean;
}

const Date = ({ date, className, tooltipDelay, tooltipLabel, short, showTime }: DateProps) => {
	const formattedDate =
		short || showTime
			? DateUtils.formatDate(date, {
					day: "2-digit",
					month: "2-digit",
					...(showTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : {}),
				})
			: DateUtils.getRelativeDateTime(date);
	const dateViewModel = DateUtils.getDateViewModel(date);
	return (
		<Tooltip delay={tooltipDelay}>
			<TooltipTrigger asChild>
				<span className={className}>{formattedDate}</span>
			</TooltipTrigger>
			<TooltipContent>
				{tooltipLabel && `${tooltipLabel} — `}
				{dateViewModel}
			</TooltipContent>
		</Tooltip>
	);
};

export default Date;
