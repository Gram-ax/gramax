import type { LucideIconType } from "@components/Atoms/Icon/LucideIcon";
import { useResolvedButtonIcon } from "@ui-kit/AnimatedIcon";
import { MenuItemRichTemplate as UiKitMenuItemRichTemplate } from "ics-ui-kit/components/menu-item";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitMenuItemRichTemplateProps = ExtractComponentGeneric<typeof UiKitMenuItemRichTemplate>;

export interface MenuItemRichTemplateProps extends Omit<UiKitMenuItemRichTemplateProps, "icon"> {
	icon?: string;
}

export const MenuItemRichTemplate = ({ icon, ...otherProps }: MenuItemRichTemplateProps) => {
	const Icon = useResolvedButtonIcon(icon) ?? undefined;

	return <UiKitMenuItemRichTemplate icon={Icon as LucideIconType | undefined} {...otherProps} />;
};
