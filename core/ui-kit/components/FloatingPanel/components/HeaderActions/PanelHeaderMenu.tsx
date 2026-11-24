import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
	useDropdownMenuOpen,
} from "@ui-kit/Dropdown";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { Indicator } from "@ui-kit/Indicator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type ComponentProps, forwardRef, type MutableRefObject, type ReactNode, useCallback } from "react";
import { FloatingTriggerButton } from "../FloatingTriggerButton";
import { PanelHeaderCollapsible } from "./PanelHeaderCollapsible";

export interface PanelHeaderMenuProps {
	icon: IconCode;
	label: string;
	children: ReactNode;
	indicator?: boolean;
	disabled?: boolean;
	onOpenChange?: (open: boolean) => void;
	triggerRef?: MutableRefObject<HTMLButtonElement | null>;
	contentProps?: ComponentProps<typeof DropdownMenuContent>;
	subContentProps?: ComponentProps<typeof DropdownMenuSubContent>;
}

export const PanelHeaderMenu = (props: PanelHeaderMenuProps) => (
	<PanelHeaderCollapsible
		indicator={props.indicator}
		inline={<InlineMenu {...props} />}
		menu={<SubMenu {...props} />}
	/>
);

const InlineMenu = ({
	icon,
	label,
	children,
	indicator,
	disabled,
	onOpenChange,
	triggerRef,
	contentProps,
}: PanelHeaderMenuProps) => (
	<DropdownMenu modal={false} onOpenChange={onOpenChange}>
		<Tooltip>
			<TooltipTrigger asChild>
				<DropdownMenuTrigger asChild disabled={disabled}>
					<InlineMenuTrigger
						disabled={disabled}
						icon={icon}
						indicator={indicator}
						label={label}
						triggerRef={triggerRef}
					/>
				</DropdownMenuTrigger>
			</TooltipTrigger>
			<TooltipContent sideOffset={2}>{label}</TooltipContent>
		</Tooltip>
		<DropdownMenuContent align="start" {...contentProps}>
			{children}
		</DropdownMenuContent>
	</DropdownMenu>
);

type InlineMenuTriggerProps = Pick<PanelHeaderMenuProps, "icon" | "label" | "indicator" | "disabled" | "triggerRef">;

const InlineMenuTrigger = forwardRef<HTMLButtonElement, InlineMenuTriggerProps>(
	({ icon, label, indicator, disabled, triggerRef, ...triggerProps }, ref) => {
		const isOpen = useDropdownMenuOpen();

		const setRefs = useCallback(
			(node: HTMLButtonElement | null) => {
				if (typeof ref === "function") ref(node);
				else if (ref) ref.current = node;
				if (triggerRef) triggerRef.current = node;
			},
			[ref, triggerRef],
		);

		return (
			<FloatingTriggerButton
				{...triggerProps}
				aria-label={label}
				className="relative"
				data-state={isOpen ? "open" : "closed"}
				disabled={disabled}
				ref={setRefs}
			>
				<Icon className="h-3.5 w-3.5" icon={icon} />
				{indicator && <Indicator className="absolute right-1 top-1 rounded-full bg-status-info" size="sm" />}
			</FloatingTriggerButton>
		);
	},
);

InlineMenuTrigger.displayName = "InlineMenuTrigger";

const SubMenu = ({
	icon,
	label,
	children,
	indicator,
	disabled,
	onOpenChange,
	subContentProps,
}: PanelHeaderMenuProps) => (
	<DropdownMenuSub onOpenChange={onOpenChange}>
		<DropdownMenuSubTrigger disabled={disabled}>
			<Icon icon={icon} />
			{label}
			{indicator && <Indicator className="rounded-full bg-status-info" size="sm" />}
		</DropdownMenuSubTrigger>
		<DropdownMenuSubContent {...subContentProps}>{children}</DropdownMenuSubContent>
	</DropdownMenuSub>
);
