import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { Button } from "@ui-kit/Button";
import {
	PanelEmptyState,
	PanelEmptyStateDescription,
	PanelEmptyStateIcon,
	type PanelEmptyStateProps,
	PanelEmptyStateTitleCentered,
} from "@ui-kit/FloatingPanel";
import type { ReactNode } from "react";
import { tv, type VariantProps } from "tailwind-variants";

const settingsEmptyStateStyles = tv({
	slots: {
		container: "flex-1 min-h-80 px-4 pb-0",
		content: "flex w-full flex-col items-center",
		footer: "flex justify-center",
	},
	variants: {
		size: {
			sm: { footer: "mt-3" },
			md: { footer: "mt-4" },
			lg: { footer: "mt-6" },
		},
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

const ACTION_BUTTON_SIZE = { sm: "xs", md: "sm", lg: "md" } as const;

export interface SettingsEmptyStateProps
	extends Pick<PanelEmptyStateProps, "className" | "size">,
		VariantProps<typeof settingsEmptyStateStyles> {
	icon: IconCode;
	title: ReactNode;
	description: ReactNode;
	action?: {
		label: ReactNode;
		onClick: () => void;
		icon?: IconCode;
	};
	children?: ReactNode;
}

export const SettingsEmptyState = ({
	icon,
	title,
	description,
	action,
	children,
	className,
	size = "md",
	opticalCenter,
}: SettingsEmptyStateProps) => {
	const styles = settingsEmptyStateStyles({ opticalCenter, size });

	return (
		<PanelEmptyState className={styles.container({ className })} size={size}>
			<div className={styles.content()}>
				<PanelEmptyStateIcon icon={icon} />
				<PanelEmptyStateTitleCentered>{title}</PanelEmptyStateTitleCentered>
				<PanelEmptyStateDescription className="max-w-md break-words">{description}</PanelEmptyStateDescription>
				{action && (
					<Button
						className={styles.footer()}
						onClick={action.onClick}
						size={ACTION_BUTTON_SIZE[size]}
						startIcon={action.icon ?? "plus"}
						type="button"
					>
						{action.label}
					</Button>
				)}
				{children && <div className={styles.footer()}>{children}</div>}
			</div>
		</PanelEmptyState>
	);
};
