import type { LucideIconType } from "@components/Atoms/Icon/LucideIcon";
import { useResolvedButtonIcon } from "@ui-kit/AnimatedIcon";
import { MenuItemIcon as UiKitMenuItemIcon } from "ics-ui-kit/components/menu-item";
import type { FC } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitMenuItemIconProps = ExtractComponentGeneric<typeof UiKitMenuItemIcon>;

interface MenuItemIconProps extends Omit<UiKitMenuItemIconProps, "icon"> {
	icon?: string;
}

export const MenuItemIcon: FC<MenuItemIconProps> = (props) => {
	const { icon, ...otherProps } = props;
	const Icon = useResolvedButtonIcon(icon) ?? undefined;
	return <UiKitMenuItemIcon {...otherProps} icon={Icon as LucideIconType | undefined} />;
};
