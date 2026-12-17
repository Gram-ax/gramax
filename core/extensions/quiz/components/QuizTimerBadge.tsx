import { cn } from "@core-ui/utils/cn";
import { Icon } from "@ui-kit/Icon";

export interface QuizTimerBadgeProps {
	time: string;
	label: string;
	warning: boolean;
}

export const QuizTimerBadge = ({ time, label, warning }: QuizTimerBadgeProps) => (
	<span className={cn("flex shrink-0 items-center gap-1 font-medium tabular-nums", warning && "text-status-warning")}>
		<Icon aria-hidden icon="clock-3" size="sm" />
		<span className="sr-only">{label}</span>
		<span aria-hidden>{time}</span>
	</span>
);
