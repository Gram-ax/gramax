import { cn } from "@core-ui/utils/cn";
import { Divider } from "@ui-kit/Divider";
import { PanelHeaderPopover } from "@ui-kit/FloatingPanel";
import type { IconCode } from "@ui-kit/Icon";
import { Label } from "@ui-kit/Label";
import { RadioGroupItem } from "@ui-kit/RadioGroup";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type ReactNode, useId } from "react";

interface ReviewMenuProps {
	align?: "start" | "center" | "end";
	icon: IconCode;
	title: string;
	headerAction?: ReactNode;
	hasIndicator?: boolean;
	indicatorClassName?: string;
	className?: string;
	children: ReactNode;
}

interface ReviewMenuSectionProps {
	title: string;
	children: ReactNode;
}

interface ReviewMenuRadioOptionProps {
	value: string;
	label: string;
	disabledReason?: string;
}

export const ReviewMenu = ({
	align = "start",
	icon,
	title,
	headerAction,
	hasIndicator,
	indicatorClassName,
	className,
	children,
}: ReviewMenuProps) => (
	<PanelHeaderPopover
		contentProps={{ align, className: cn("overflow-hidden p-0", className), sideOffset: 6 }}
		icon={icon}
		indicator={hasIndicator}
		indicatorClassName={indicatorClassName}
		label={title}
	>
		<div className="flex h-10 items-center justify-between gap-2 px-3">
			<span className="text-sm font-semibold">{title}</span>
			{headerAction}
		</div>
		<Divider />
		<div className="space-y-3 p-2">{children}</div>
	</PanelHeaderPopover>
);

export const ReviewMenuSection = ({ title, children }: ReviewMenuSectionProps) => {
	return (
		<section className="space-y-1.5">
			<div className="px-2 pt-1 text-xs text-muted">{title}</div>
			{children}
		</section>
	);
};

export const ReviewMenuRadioOption = ({ value, label, disabledReason }: ReviewMenuRadioOptionProps) => {
	const id = useId();
	const disabled = Boolean(disabledReason);

	const option = (
		<div className="flex items-center gap-2 px-2 py-1.5">
			<RadioGroupItem disabled={disabled} id={id} value={value} />
			<Label
				className={cn(
					"flex-1 text-sm font-normal",
					disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
				)}
				htmlFor={id}
			>
				{label}
			</Label>
		</div>
	);

	if (!disabled) return option;

	return (
		<Tooltip>
			<TooltipTrigger asChild>{option}</TooltipTrigger>
			<TooltipContent>{disabledReason}</TooltipContent>
		</Tooltip>
	);
};
