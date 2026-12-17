import { cn } from "@core-ui/utils/cn";
import { Slot } from "@radix-ui/react-slot";
import { forwardRef, type HTMLAttributes } from "react";

export interface BlockFrameProps extends HTMLAttributes<HTMLElement> {
	/** `none`: the outline lies on the block's own edge, as on a picture; `md`: the same inset on every side. */
	inset?: "none" | "md";
	/** Frame the child element itself instead of a div around it, so the block keeps its markup. */
	asChild?: boolean;
}

/** The editor's selection frame of an article block: every block that is outlined when selected is outlined by it. */
export const BlockFrame = forwardRef<HTMLDivElement, BlockFrameProps>(
	({ inset = "none", asChild, className, ...props }, ref) => {
		const Frame = asChild ? Slot : "div";
		return (
			<Frame
				className={cn(inset === "md" && "rounded-lg p-2", className) || undefined}
				data-focusable="true"
				ref={ref}
				{...props}
			/>
		);
	},
);
