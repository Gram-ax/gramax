import type { LucideIconType } from "@components/Atoms/Icon/LucideIcon";
import { useResolvedButtonIcon } from "@ui-kit/AnimatedIcon";
import { FeatureIcon as FeatureIconComponent } from "ics-ui-kit/components/icon";
import type { FC } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

export type FeatureIconProps = Omit<ExtractComponentGeneric<typeof FeatureIconComponent>, "icon"> & {
	icon: string;
	className?: string;
};

export const FeatureIcon: FC<FeatureIconProps> = (props) => {
	const { icon, ...otherProps } = props;
	const Icon = useResolvedButtonIcon(icon);
	if (!Icon) return null;
	return <FeatureIconComponent icon={Icon as LucideIconType} {...otherProps} />;
};
