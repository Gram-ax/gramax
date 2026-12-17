import { StaticIcons } from "@ui-kit/AnimatedIcon";
import { SelectItemIndicator as UiKitSelectItemIndicator } from "ics-ui-kit/components/select";
import { type ComponentPropsWithoutRef, type ElementRef, forwardRef } from "react";

export const SelectItemIndicator = forwardRef<
	ElementRef<typeof UiKitSelectItemIndicator>,
	ComponentPropsWithoutRef<typeof UiKitSelectItemIndicator>
>((props, ref) => (
	<StaticIcons>
		<UiKitSelectItemIndicator {...props} ref={ref} />
	</StaticIcons>
));
