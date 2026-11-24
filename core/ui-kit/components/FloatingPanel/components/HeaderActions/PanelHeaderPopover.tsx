import { cn } from "@core-ui/utils/cn";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { Indicator } from "@ui-kit/Indicator";
import { Popover, PopoverAnchor, PopoverContent } from "@ui-kit/Popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import {
	type ComponentProps,
	forwardRef,
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { FloatingTriggerButton } from "../FloatingTriggerButton";
import { type HeaderActionOverflow, PanelHeaderCollapsible } from "./PanelHeaderCollapsible";

type PopoverContentProps = ComponentProps<typeof PopoverContent>;

export interface PanelHeaderPopoverProps {
	icon: IconCode;
	label: string;
	children: ReactNode;
	indicator?: boolean;
	indicatorClassName?: string;
	disabled?: boolean;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	anchorRef?: RefObject<HTMLElement>;
	contentProps?: Omit<PopoverContentProps, "children">;
	"data-testid"?: string;
}

const useActionOpenState = (open: boolean | undefined, onOpenChange: ((open: boolean) => void) | undefined) => {
	const [localOpen, setLocalOpen] = useState(false);

	const setOpen = useCallback(
		(next: boolean) => {
			setLocalOpen(next);
			onOpenChange?.(next);
		},
		[onOpenChange],
	);

	return { open: open ?? localOpen, setOpen };
};

export const PanelHeaderPopover = (props: PanelHeaderPopoverProps) => {
	const { icon, label, indicator, indicatorClassName, disabled, anchorRef, contentProps, children } = props;
	const { open, setOpen } = useActionOpenState(props.open, props.onOpenChange);
	const triggerRef = useRef<HTMLButtonElement>(null);

	return (
		<PanelHeaderCollapsible
			indicator={indicator}
			inline={
				<PopoverActionTrigger
					data-testid={props["data-testid"]}
					disabled={disabled}
					icon={icon}
					indicator={indicator}
					indicatorClassName={indicatorClassName}
					label={label}
					onClick={() => setOpen(!open)}
					open={open}
					ref={triggerRef}
				/>
			}
			menu={({ requestOpen }) => (
				<DropdownMenuItem disabled={disabled} onSelect={requestOpen}>
					<Icon icon={icon} />
					{label}
					{indicator && (
						<Indicator className={cn("rounded-full bg-status-info", indicatorClassName)} size="sm" />
					)}
				</DropdownMenuItem>
			)}
			persistent={(overflow) => (
				<ActionPopover
					anchorRef={anchorRef ?? (overflow.overflowed ? overflow.anchorRef : triggerRef)}
					contentProps={contentProps}
					onOpenChange={setOpen}
					open={open}
					overflow={overflow}
					triggerRef={triggerRef}
				>
					{children}
				</ActionPopover>
			)}
		/>
	);
};

interface PopoverActionTriggerProps {
	icon: IconCode;
	label: string;
	open: boolean;
	onClick: () => void;
	indicator?: boolean;
	indicatorClassName?: string;
	disabled?: boolean;
	"data-testid"?: string;
}

const PopoverActionTrigger = forwardRef<HTMLButtonElement, PopoverActionTriggerProps>(
	({ icon, label, open, onClick, indicator, indicatorClassName, disabled, ...rest }, ref) => (
		<Tooltip>
			<TooltipTrigger asChild>
				<FloatingTriggerButton
					aria-expanded={open}
					aria-label={label}
					className="relative"
					data-state={open ? "open" : "closed"}
					data-testid={rest["data-testid"]}
					disabled={disabled}
					onClick={onClick}
					ref={ref}
				>
					<Icon className="h-3.5 w-3.5" icon={icon} />
					{indicator && (
						<Indicator
							className={cn("absolute right-1 top-1 rounded-full bg-status-info", indicatorClassName)}
							size="sm"
						/>
					)}
				</FloatingTriggerButton>
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	),
);

PopoverActionTrigger.displayName = "PopoverActionTrigger";

interface ActionPopoverProps {
	overflow: HeaderActionOverflow;
	anchorRef: RefObject<HTMLElement>;
	triggerRef: RefObject<HTMLButtonElement>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	contentProps?: Omit<PopoverContentProps, "children">;
	children: ReactNode;
}

const ActionPopover = ({
	overflow,
	anchorRef,
	triggerRef,
	open,
	onOpenChange,
	contentProps,
	children,
}: ActionPopoverProps) => {
	const { openRequested, consumeOpenRequest } = overflow;

	useEffect(() => {
		if (!openRequested) return;
		consumeOpenRequest();
		onOpenChange(true);
	}, [openRequested, consumeOpenRequest, onOpenChange]);

	const onInteractOutside: PopoverContentProps["onInteractOutside"] = (event) => {
		contentProps?.onInteractOutside?.(event);
		// the trigger toggles the popover itself; letting the outside click close it first would reopen it at once
		if (triggerRef.current?.contains(event.target as Node)) event.preventDefault();
	};

	return (
		<Popover modal={false} onOpenChange={onOpenChange} open={open}>
			<PopoverAnchor virtualRef={anchorRef} />
			<PopoverContent {...contentProps} onInteractOutside={onInteractOutside}>
				{children}
			</PopoverContent>
		</Popover>
	);
};
