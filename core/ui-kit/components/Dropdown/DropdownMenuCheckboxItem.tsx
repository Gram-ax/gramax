import { AnimatedIconTriggerContext, StaticSelectionCheck, useAnimatedIconTrigger } from "@ui-kit/AnimatedIcon";
import { DropdownMenuCheckboxItem as UiKitDropdownMenuCheckboxItem } from "ics-ui-kit/components/dropdown";
import { forwardRef } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

interface UiKitDropdownMenuCheckboxItemProps extends ExtractComponentGeneric<typeof UiKitDropdownMenuCheckboxItem> {}

export const DropdownMenuCheckboxItem = forwardRef<HTMLDivElement, UiKitDropdownMenuCheckboxItemProps>(
	({ onPointerEnter, onPointerLeave, onFocus, onBlur, ...props }, ref) => {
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
					<UiKitDropdownMenuCheckboxItem
						{...props}
						{...handlers}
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
