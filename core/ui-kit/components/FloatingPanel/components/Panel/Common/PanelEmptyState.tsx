import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { cn } from "@core-ui/utils/cn";
import { PlayAnimatedIcon } from "@ui-kit/AnimatedIcon";
import { FeatureIcon } from "@ui-kit/Icon";
import type { Icon } from "ics-ui-kit/components/icon";
import { createContext, type HTMLAttributes, useContext } from "react";
import { tv, type VariantProps } from "tailwind-variants";

const panelEmptyStateStyles = tv({
	slots: {
		container: "flex flex-col items-center justify-center w-full h-full pb-20",
		title: "font-semibold text-muted",
		description: "text-center text-muted font-normal",
		icon: "rounded-full bg-status-neutral-bg-hover text-muted [&>svg]:shrink-0",
	},
	variants: {
		size: {
			sm: {
				title: "mt-3 mb-2 text-sm",
				description: "text-xs",
				icon: "p-3.5 w-8 h-8 [&>svg]:size-4",
			},
			md: {
				title: "mt-4 mb-2 text-base",
				description: "text-sm",
				icon: "p-4 size-12 [&>svg]:size-5",
			},
			lg: {
				title: "mt-5 mb-3 text-xl",
				description: "text-base",
				icon: "p-5 size-16 [&>svg]:size-6",
			},
		},
	},
	defaultVariants: {
		size: "sm",
	},
});

export interface PanelEmptyStateProps
	extends HTMLAttributes<HTMLDivElement>,
		VariantProps<typeof panelEmptyStateStyles> {}

const PanelEmptyStateSizeContext = createContext<PanelEmptyStateProps["size"]>("sm");

export type PanelEmptyStateDescriptionProps = HTMLAttributes<HTMLDivElement>;

export type PanelEmptyStateTitleProps = HTMLAttributes<HTMLHeadingElement>;

interface PanelEmptyStateIconProps extends Omit<UiKitIconProps, "icon"> {
	icon: IconCode;
}

export const PanelEmptyState = ({ className, size = "sm", ...otherProps }: PanelEmptyStateProps) => {
	const { container } = panelEmptyStateStyles({ size });
	return (
		<PanelEmptyStateSizeContext.Provider value={size}>
			<div className={container({ className })} {...otherProps} />
		</PanelEmptyStateSizeContext.Provider>
	);
};

export const PanelEmptyStateTitle = ({ className, ...otherProps }: PanelEmptyStateTitleProps) => {
	const size = useContext(PanelEmptyStateSizeContext);
	const { title } = panelEmptyStateStyles({ size });
	return <h2 className={title({ className })} {...otherProps} />;
};

export const PanelEmptyStateTitleCentered = ({ className, ...otherProps }: PanelEmptyStateTitleProps) => (
	<PanelEmptyStateTitle className={cn("text-center", className)} {...otherProps} />
);

export const PanelEmptyStateDescription = ({ className, ...otherProps }: PanelEmptyStateDescriptionProps) => {
	const size = useContext(PanelEmptyStateSizeContext);
	const { description } = panelEmptyStateStyles({ size });
	return <div className={description({ className })} {...otherProps} />;
};

type UiKitIconProps = React.ComponentProps<typeof Icon>;

export const PanelEmptyStateIcon = ({ icon, className, ...otherProps }: PanelEmptyStateIconProps) => {
	const size = useContext(PanelEmptyStateSizeContext);
	const { icon: iconStyles } = panelEmptyStateStyles({ size });
	return (
		<PlayAnimatedIcon delay={100} play>
			<FeatureIcon className={iconStyles({ className })} icon={icon} {...otherProps} />
		</PlayAnimatedIcon>
	);
};
