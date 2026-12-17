import { AnimatedIconTriggerContext, StaticSelectionCheck, useAnimatedIconTrigger } from "@ui-kit/AnimatedIcon";
import { DropdownMenuSubTrigger as UiKitDropdownMenuSubTrigger } from "ics-ui-kit/components/dropdown";
import { forwardRef } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

interface UiKitDropdownMenuSubTriggerProps extends ExtractComponentGeneric<typeof UiKitDropdownMenuSubTrigger> {}

export const DropdownMenuSubTrigger = forwardRef<HTMLDivElement, UiKitDropdownMenuSubTriggerProps>(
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
					<UiKitDropdownMenuSubTrigger {...props} {...handlers} data-testid="dropdown-item" ref={ref} />
				</AnimatedIconTriggerContext.Provider>
			</StaticSelectionCheck>
		);
	},
);
