import type { IconCode, LucideIconType } from "@components/Atoms/Icon/LucideIcon";
import { cn } from "@core-ui/utils/cn";
import { css } from "@emotion/react";
import styled from "@emotion/styled";
import { useResolvedButtonIcon } from "@ui-kit/AnimatedIcon";
import { Icon as UiKitIcon } from "ics-ui-kit/components/icon";
import { forwardRef } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitIconProps = ExtractComponentGeneric<typeof UiKitIcon>;

export interface IconProps extends Omit<UiKitIconProps, "icon" | "size"> {
	icon: IconCode;
	color?: string;
	/** The kit scale, or `em`: as large as the surrounding text, for icons inside article content and text runs. */
	size?: UiKitIconProps["size"] | "em";
}

const NonStyledIcon = forwardRef<SVGSVGElement, IconProps>((props, ref) => {
	const { icon, color, size, className, ...otherProps } = props;
	const Icon = useResolvedButtonIcon(typeof icon === "string" ? icon : undefined);
	if (!Icon) return null;

	return (
		<UiKitIcon
			className={size === "em" ? cn("em-icon inline-block size-[1em] align-middle", className) : className}
			icon={Icon as LucideIconType}
			ref={ref}
			size={size === "em" ? undefined : size}
			{...otherProps}
		/>
	);
});

export const Icon = styled(NonStyledIcon)`
	${({ color }) =>
		color &&
		css`
		color: ${color};
	`}
`;
