import { useResolveShortcut } from "@core-ui/hooks/useResolveShortcut";
import { cn } from "@core-ui/utils/cn";
import { TooltipShortcut as UiKitTooltipShortcut } from "ics-ui-kit/components/tooltip";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitTooltipShortcutProps = ExtractComponentGeneric<typeof UiKitTooltipShortcut>;

export interface TooltipShortcutProps extends Omit<UiKitTooltipShortcutProps, "children"> {
	value: string;
}

export const TooltipShortcut = ({ value, className, ...otherProps }: TooltipShortcutProps) => {
	const keys = useResolveShortcut(value);

	return (
		<UiKitTooltipShortcut {...otherProps} className={cn("text-secondary-fg", className)}>
			{keys}
		</UiKitTooltipShortcut>
	);
};
