import type { LucideIconType } from "@components/Atoms/Icon/LucideIcon";
import { useResolvedButtonIcon } from "@ui-kit/AnimatedIcon";
import { MenuItemActionTemplate as UiKitMenuItemActionTemplate } from "ics-ui-kit/components/menu-item";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitMenuItemActionTemplateProps = ExtractComponentGeneric<typeof UiKitMenuItemActionTemplate>;

interface MenuItemActionProps extends Omit<UiKitMenuItemActionTemplateProps, "icon"> {
	icon?: string;
}

export const MenuItemAction = (props: MenuItemActionProps) => {
	const { icon, ...otherProps } = props;
	const Icon = useResolvedButtonIcon(icon) ?? undefined;

	return <UiKitMenuItemActionTemplate {...otherProps} icon={Icon as LucideIconType | undefined} />;
};
