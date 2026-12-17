import LucideIcon, { type LucideIconType } from "@components/Atoms/Icon/LucideIcon";
import { IconButton as UiKitIconButton } from "ics-ui-kit/components/button";
import type { AnimatedIconComponent } from "lucide-animated-icons/core";
import { forwardRef } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitIconButtonProps = ExtractComponentGeneric<typeof UiKitIconButton>;

export interface IconButtonProps extends Omit<UiKitIconButtonProps, "icon"> {
	icon: string | AnimatedIconComponent;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>((props, ref) => {
	const { icon, ...otherProps } = props;
	const Icon = typeof icon === "string" ? LucideIcon(icon) : icon;
	if (!Icon) return null;
	return <UiKitIconButton icon={Icon as LucideIconType} ref={ref} {...otherProps} />;
});
