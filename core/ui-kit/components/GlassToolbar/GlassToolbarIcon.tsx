import type { IconCode, LucideIconType } from "@components/Atoms/Icon/LucideIcon";
import { useResolvedButtonIcon } from "@ui-kit/AnimatedIcon";
import { GlassToolbarIcon as UiKitToolbarIcon } from "ics-ui-kit/components/glass-toolbar";
import type { AnimatedIconComponent } from "lucide-animated-icons/core";
import { forwardRef } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitToolbarIconProps = ExtractComponentGeneric<typeof UiKitToolbarIcon>;

export interface GlassToolbarIconProps extends Omit<UiKitToolbarIconProps, "icon"> {
	icon?: IconCode | AnimatedIconComponent;
}

export const GlassToolbarIcon = forwardRef<SVGSVGElement, GlassToolbarIconProps>((props, ref) => {
	const { icon, ...otherProps } = props;
	const resolvedIcon = useResolvedButtonIcon(typeof icon === "string" ? icon : undefined);
	const Icon = typeof icon === "string" ? resolvedIcon : icon;
	if (!Icon) return null;

	return <UiKitToolbarIcon icon={Icon as LucideIconType} ref={ref} {...otherProps} />;
});
