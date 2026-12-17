import { AnimatedIconTriggerContext, StaticSelectionCheck, useAnimatedIconTrigger } from "@ui-kit/AnimatedIcon";
import { SelectOption as UiKitSelectOption } from "ics-ui-kit/components/select";
import { type ComponentProps, forwardRef } from "react";

export const SelectOption = forwardRef<HTMLDivElement, ComponentProps<typeof UiKitSelectOption>>(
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
					<UiKitSelectOption {...props} {...handlers} ref={ref} />
				</AnimatedIconTriggerContext.Provider>
			</StaticSelectionCheck>
		);
	},
);
