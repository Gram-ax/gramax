import { cn } from "@core-ui/utils/cn";
import { Progress as UiKitProgress, type ProgressProps as UiKitProgressProps } from "ics-ui-kit/components/progress";

type ProgressProps = UiKitProgressProps & {
	/** For a value that changes many times a second: each change restarts the kit's 500 ms eased transition. */
	instant?: boolean;
};

export const Progress = ({ instant, indicatorClassName, ...props }: ProgressProps) => (
	<UiKitProgress {...props} indicatorClassName={cn(instant && "transition-none", indicatorClassName)} />
);
