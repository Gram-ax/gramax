import { StaticSelectionCheck } from "@ui-kit/AnimatedIcon";
import { narrowVariant, useComponentVariant } from "@ui-kit/hooks/useComponentVariant";
import { DropdownMenuContent as UiKitDropdownMenuContent } from "ics-ui-kit/components/dropdown";
import { type FC, forwardRef } from "react";
import { tv } from "tailwind-variants";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";
import { VIEWPORT_PADDING } from "../../lib/floating";
import { useDropdownMenuAnchoredPopoverContext } from "./DropdownMenuAnchoredPopover";
import { useDropdownMenuHasOpened } from "./DropdownMenuOpenContext";

const dropdownMenuContentStyles = tv({
	// A long item is cut, not stretching the menu across the screen; a menu that needs more says so in className.
	base: "max-w-xs",
	variants: {
		variant: {
			glass: "bg-alpha-20 [--glass-regular:var(--glass-thin)]",
		},
	},
});

interface UiKitDropdownMenuContentProps extends ExtractComponentGeneric<typeof UiKitDropdownMenuContent> {}

export const DropdownMenuContent: FC<UiKitDropdownMenuContentProps> = forwardRef(
	({ className, collisionPadding = VIEWPORT_PADDING, onInteractOutside, ...props }, ref) => {
		const variant = narrowVariant(useComponentVariant().variant, ["glass"]);
		const anchoredPopover = useDropdownMenuAnchoredPopoverContext();
		// A closed menu renders nothing, but mounting its portal, popper and presence for every card still costs.
		const hasOpened = useDropdownMenuHasOpened();
		if (!hasOpened && !props.forceMount) return null;

		return (
			<StaticSelectionCheck>
				<UiKitDropdownMenuContent
					className={dropdownMenuContentStyles({ variant, className })}
					collisionPadding={collisionPadding}
					onInteractOutside={(event) => {
						if (anchoredPopover?.containsTarget(event.target)) event.preventDefault();
						onInteractOutside?.(event);
					}}
					ref={ref}
					{...props}
					data-dropdown-menu-content
					data-qa="dropdown-content"
					data-testid="dropdown-content"
				/>
			</StaticSelectionCheck>
		);
	},
);
