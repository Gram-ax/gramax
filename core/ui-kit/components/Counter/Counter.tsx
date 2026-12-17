import { cn } from "@core-ui/utils/cn";
import { Counter as UiKitCounter } from "ics-ui-kit/components/counter";
import { type ComponentProps, forwardRef } from "react";

type CounterProps = ComponentProps<typeof UiKitCounter>;

/**
 * The kit's counter. A plain number (`variant="text"` without a status) takes the colour of the text around it,
 * softened, as the kit's Tooltip softens its secondary text: the kit paints it `text-muted`, a grey that is lost
 * on a coloured button and stays grey when the text beside it turns red.
 */
export const Counter = forwardRef<HTMLElement, CounterProps>(({ className, variant, status, ...props }, ref) => (
	<UiKitCounter
		{...props}
		className={cn(variant === "text" && (!status || status === "default") && "text-current opacity-70", className)}
		ref={ref}
		status={status}
		variant={variant}
	/>
));
