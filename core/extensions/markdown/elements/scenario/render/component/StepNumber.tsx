import { cn } from "@core-ui/utils/cn";
import type { ReactElement } from "react";

interface StepNumberProps {
	number: number;
	/** The step on view is filled; the passed ones in the history are outlined. */
	current?: boolean;
}

/** A step's place in the reader's path, the same in the history and before the step on view. */
const StepNumber = ({ number, current = false }: StepNumberProps): ReactElement => (
	<span
		className={cn(
			"scenario-step-number relative z-[1] flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums",
			current
				? "bg-primary-accent text-inverse-primary-fg"
				: "border border-secondary-border bg-secondary-bg text-muted",
		)}
		data-search-ignore=""
	>
		{number}
	</span>
);

export default StepNumber;
