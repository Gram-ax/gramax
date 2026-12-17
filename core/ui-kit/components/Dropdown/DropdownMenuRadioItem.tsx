import { AnimatedIconTriggerContext, StaticSelectionCheck, useAnimatedIconTrigger } from "@ui-kit/AnimatedIcon";
import { DropdownMenuRadioItem as UiKitDropdownMenuRadioItem } from "ics-ui-kit/components/dropdown";
import { forwardRef } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

interface UiKitDropdownMenuRadioItemProps extends ExtractComponentGeneric<typeof UiKitDropdownMenuRadioItem> {}

export const DropdownMenuRadioItem = forwardRef<HTMLDivElement, UiKitDropdownMenuRadioItemProps>(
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
					<UiKitDropdownMenuRadioItem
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
