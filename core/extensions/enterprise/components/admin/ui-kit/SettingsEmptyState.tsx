import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { Button } from "@ui-kit/Button";
import {
	PanelEmptyState,
	PanelEmptyStateDescription,
	PanelEmptyStateIcon,
	type PanelEmptyStateProps,
	PanelEmptyStateTitle,
} from "@ui-kit/FloatingPanel";
import type { ReactNode } from "react";
import { tv, type VariantProps } from "tailwind-variants";

const settingsEmptyStateStyles = tv({
	slots: {
		container: "flex-1 min-h-80 px-4 pb-0",
		content: "flex w-full flex-col items-center",
	},
	variants: {
		opticalCenter: {
			true: {
				container: "justify-start",
				content: "flex-1 max-h-[40rem] justify-center pb-20",
			},
		},
	},
	defaultVariants: {
		opticalCenter: true,
	},
});

export interface SettingsEmptyStateProps
	extends Pick<PanelEmptyStateProps, "className" | "size">,
		VariantProps<typeof settingsEmptyStateStyles> {
	icon: IconCode;
	title: ReactNode;
	description: ReactNode;
	action?: {
		label: ReactNode;
		onClick: () => void;
	};
}

export const SettingsEmptyState = ({
	icon,
	title,
	description,
	action,
	className,
	size = "lg",
	opticalCenter,
}: SettingsEmptyStateProps) => {
	const { container, content } = settingsEmptyStateStyles({ opticalCenter });

	return (
		<PanelEmptyState className={container({ className })} size={size}>
			<div className={content()}>
				<PanelEmptyStateIcon icon={icon} />
				<PanelEmptyStateTitle className="text-center">{title}</PanelEmptyStateTitle>
				<PanelEmptyStateDescription className="max-w-md break-words">{description}</PanelEmptyStateDescription>
				{action && (
					<Button className="mt-6" onClick={action.onClick} startIcon="plus" type="button" variant="outline">
						{action.label}
					</Button>
				)}
			</div>
		</PanelEmptyState>
	);
};
