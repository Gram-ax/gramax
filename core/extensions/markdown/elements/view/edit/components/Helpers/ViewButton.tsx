import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import t from "@ext/localization/locale/translate";
import { useViewSurfaceVariant } from "@ext/markdown/elements/view/models/ViewSurfaceVariant";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	useDropdownMenuOpen,
} from "@ui-kit/Dropdown";
import { PanelHeaderMenu } from "@ui-kit/FloatingPanel";
import { GlassToolbarIcon, GlassToolbarTriggerChevron } from "@ui-kit/GlassToolbar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { forwardRef, type ReactNode } from "react";

export interface ViewButtonProps {
	icon: string;
	children: ReactNode;
	tooltipText: string;
	disabled?: boolean;
	empty?: boolean;
	active?: boolean;
	trigger?: JSX.Element;
}

type ViewButtonTriggerProps = {
	icon: string;
	tooltipText: string;
	disabled: boolean;
	active: boolean;
};

const ViewButtonTrigger = forwardRef<HTMLButtonElement, ViewButtonTriggerProps>(
	({ icon, tooltipText, disabled, active, ...otherProps }, ref) => {
		const isOpen = useDropdownMenuOpen();

		return (
			<GlassToolbarTriggerChevron
				{...otherProps}
				active={active}
				aria-label={tooltipText}
				className="disabled:pointer-events-auto disabled:cursor-not-allowed"
				data-state={isOpen ? "open" : "closed"}
				disabled={disabled}
				ref={ref}
			>
				<GlassToolbarIcon icon={icon as IconCode} />
			</GlassToolbarTriggerChevron>
		);
	},
);

ViewButtonTrigger.displayName = "ViewButtonTrigger";

const ViewButton = ({
	icon,
	disabled = false,
	children,
	tooltipText,
	empty = false,
	active = false,
	trigger,
}: ViewButtonProps) => {
	const variant = useViewSurfaceVariant();

	const content = (
		<>
			<DropdownMenuLabel>{tooltipText}</DropdownMenuLabel>
			<DropdownMenuSeparator />
			{empty && <DropdownMenuItem disabled>{t("properties.no-values")}</DropdownMenuItem>}
			{children}
		</>
	);

	if (variant === "panel" && !trigger)
		return (
			<PanelHeaderMenu disabled={disabled} icon={icon as IconCode} indicator={active} label={tooltipText}>
				{content}
			</PanelHeaderMenu>
		);

	return (
		<DropdownMenu modal={false}>
			{trigger ? (
				<DropdownMenuTrigger asChild disabled={disabled}>
					{trigger}
				</DropdownMenuTrigger>
			) : (
				<Tooltip>
					<TooltipTrigger asChild>
						<DropdownMenuTrigger asChild disabled={disabled}>
							<ViewButtonTrigger
								active={active}
								disabled={disabled}
								icon={icon}
								tooltipText={tooltipText}
							/>
						</DropdownMenuTrigger>
					</TooltipTrigger>
					<TooltipContent sideOffset={2}>{tooltipText}</TooltipContent>
				</Tooltip>
			)}
			<DropdownMenuContent align="start">{content}</DropdownMenuContent>
		</DropdownMenu>
	);
};

export default ViewButton;
