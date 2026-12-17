import LucideIcon, { type LucideIconType } from "@components/Atoms/Icon/LucideIcon";
import { ProgressIconButton as UiKitProgressIconButton } from "ics-ui-kit/components/progress";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitProgressIconButtonProps = ExtractComponentGeneric<typeof UiKitProgressIconButton>;

interface ProgressIconButtonProps extends Omit<UiKitProgressIconButtonProps, "icon"> {
	icon: string;
}

export const ProgressIconButton = (props: ProgressIconButtonProps) => {
	const { icon, ...otherProps } = props;
	const lucideIcon = LucideIcon(icon);

	return <UiKitProgressIconButton icon={lucideIcon as LucideIconType} {...otherProps} />;
};

/** The ⟳ of `ProgressBlockTemplate`, which draws it inset and heavier so it weighs the same as the ✕ beside it. */
export const ProgressRetryIconButton = (props: Omit<ProgressIconButtonProps, "icon">) => (
	<ProgressIconButton icon="rotate-cw" iconClassName="p-0.5 stroke-[2.3px]" {...props} />
);
