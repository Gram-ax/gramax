import { AnimatedIconTriggerContext, StaticSelectionCheck, useAnimatedIconTrigger } from "@ui-kit/AnimatedIcon";
import { DropdownMenuItem as UiKitDropdownMenuItem } from "ics-ui-kit/components/dropdown";
import { forwardRef } from "react";
import { tv } from "tailwind-variants";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type DropdownMenuItemType = "default" | "danger";

interface UiKitDropdownMenuItemProps extends ExtractComponentGeneric<typeof UiKitDropdownMenuItem> {
	type?: DropdownMenuItemType;
}

const dropdownMenuItemVariants = tv({
	variants: {
		type: {
			default: "",
			// As the bulk deletion in the admin tables (`DeleteSelectedButton`): red on a red tint, not on the grey hover.
			danger: "hover:!bg-status-error/10 focus:!bg-status-error/10 hover:text-status-error-fg focus:text-status-error-fg",
		},
	},
});

export const DropdownMenuItem = forwardRef<HTMLDivElement, UiKitDropdownMenuItemProps>(
	({ type, className, onPointerEnter, onPointerLeave, onFocus, onBlur, ...props }, ref) => {
		const { hub, handlers } = useAnimatedIconTrigger<HTMLDivElement>({
			focus: "always",
			onPointerEnter,
			onPointerLeave,
			onFocus,
			onBlur,
		});

		return (
			<StaticSelectionCheck>
				<AnimatedIconTriggerContext.Provider value={hub}>
					<UiKitDropdownMenuItem
						{...props}
						{...handlers}
						className={dropdownMenuItemVariants({ type, className })}
						data-dropdown-item-type={type}
						data-dropdown-menu-item
						data-qa="qa-clickable"
						data-testid="dropdown-item"
						ref={ref}
					/>
				</AnimatedIconTriggerContext.Provider>
			</StaticSelectionCheck>
		);
	},
);
