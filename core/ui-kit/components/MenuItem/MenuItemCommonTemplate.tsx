import type { LucideIconType } from "@components/Atoms/Icon/LucideIcon";
import { useResolvedButtonIcon } from "@ui-kit/AnimatedIcon";
import { MenuItemCommonTemplate as UiKitMenuItemCommonTemplate } from "ics-ui-kit/components/menu-item";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitMenuItemCommonTemplateProps = ExtractComponentGeneric<typeof UiKitMenuItemCommonTemplate>;

export interface MenuItemCommonTemplateProps extends Omit<UiKitMenuItemCommonTemplateProps, "icon"> {
	icon?: string;
}

export const MenuItemCommonTemplate = ({ icon, ...otherProps }: MenuItemCommonTemplateProps) => {
	const Icon = useResolvedButtonIcon(icon) ?? undefined;

	return <UiKitMenuItemCommonTemplate icon={Icon as LucideIconType | undefined} {...otherProps} />;
};
