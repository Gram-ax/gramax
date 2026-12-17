import { narrowVariant, useComponentVariant } from "@ui-kit/hooks/useComponentVariant";
import { PopoverContent as UiKitPopoverContent } from "ics-ui-kit/components/popover";
import { forwardRef } from "react";
import { tv } from "tailwind-variants";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";
import { VIEWPORT_PADDING } from "../../lib/floating";

const popoverContentStyles = tv({
	variants: {
		variant: {
			glass: "bg-alpha-20 [--glass-regular:var(--glass-thin)]",
		},
	},
});

export interface UiKitPopoverContentProps extends ExtractComponentGeneric<typeof UiKitPopoverContent> {}

export const PopoverContent = forwardRef<HTMLDivElement, UiKitPopoverContentProps>(
	({ className, collisionPadding = VIEWPORT_PADDING, ...props }, ref) => {
		const variant = narrowVariant(useComponentVariant().variant, ["glass"]);
		return (
			<UiKitPopoverContent
				className={popoverContentStyles({ variant, className })}
				collisionPadding={collisionPadding}
				ref={ref}
				{...props}
			/>
		);
	},
);
