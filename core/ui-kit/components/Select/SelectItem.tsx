import { AnimatedIconTriggerContext, StaticSelectionCheck, useAnimatedIconTrigger } from "@ui-kit/AnimatedIcon";
import { SelectItem as UiKitSelectItem } from "ics-ui-kit/components/select";
import type { FC } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitSelectProps = ExtractComponentGeneric<typeof UiKitSelectItem>;

interface SelectItemProps extends UiKitSelectProps {}

export const SelectItem: FC<SelectItemProps> = ({ onPointerEnter, onPointerLeave, onFocus, onBlur, ...props }) => {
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
				<UiKitSelectItem
					data-qa={"qa-clickable"}
					data-raidx-select-item
					{...props}
					{...handlers}
					data-testid="select-item"
				/>
			</AnimatedIconTriggerContext.Provider>
		</StaticSelectionCheck>
	);
};
