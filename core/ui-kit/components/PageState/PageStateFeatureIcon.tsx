import LucideIcon from "@components/Atoms/Icon/LucideIcon";
import { PageStateFeatureIcon as UiKitPageStateFeatureIcon } from "ics-ui-kit/components/page-state";
import type { FC } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitPageStateFeatureIconProps = ExtractComponentGeneric<typeof UiKitPageStateFeatureIcon>;

interface PageStateFeatureIconProps extends Omit<UiKitPageStateFeatureIconProps, "icon"> {
	icon: string;
}

/** Takes an icon code; the ui-kit one wants a component. */
export const PageStateFeatureIcon: FC<PageStateFeatureIconProps> = (props) => {
	const { icon, ...otherProps } = props;
	const Icon = LucideIcon(icon);
	if (!Icon) return null;

	return <UiKitPageStateFeatureIcon {...otherProps} icon={Icon as UiKitPageStateFeatureIconProps["icon"]} />;
};
