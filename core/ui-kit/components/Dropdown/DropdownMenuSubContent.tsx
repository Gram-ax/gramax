import { StaticSelectionCheck } from "@ui-kit/AnimatedIcon";
import { narrowVariant, useComponentVariant } from "@ui-kit/hooks/useComponentVariant";
import { DropdownMenuSubContent as UiKitDropdownMenuSubContent } from "ics-ui-kit/components/dropdown";
import { type FC, forwardRef } from "react";
import { tv } from "tailwind-variants";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";
import { VIEWPORT_PADDING } from "../../lib/floating";

const dropdownMenuSubContentStyles = tv({
	base: "max-h-[var(--radix-dropdown-menu-content-available-height)] max-w-xs !overflow-y-auto",
	variants: {
		variant: {
			glass: "bg-alpha-20 [--glass-regular:var(--glass-thin)]",
		},
	},
});

interface UiKitDropdownMenuSubContentProps extends ExtractComponentGeneric<typeof UiKitDropdownMenuSubContent> {}

export const DropdownMenuSubContent: FC<UiKitDropdownMenuSubContentProps> = forwardRef(
	({ className, collisionPadding = VIEWPORT_PADDING, ...props }, ref) => {
		const variant = narrowVariant(useComponentVariant().variant, ["glass"]);
		return (
			<StaticSelectionCheck>
				<UiKitDropdownMenuSubContent
					{...props}
					className={dropdownMenuSubContentStyles({ variant, className })}
					collisionPadding={collisionPadding}
					data-dropdown-menu-sub-content
					data-qa="dropdown-menu-content"
					data-testid="sub-content"
					ref={ref}
				/>
			</StaticSelectionCheck>
		);
	},
);
