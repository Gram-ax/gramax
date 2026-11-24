import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ReactElement, ReactNode } from "react";

interface SettingsPopoverProps {
	title: string;
	summary: string;
	trigger: ReactElement;
	children: ReactNode;
}

export const SettingsPopover = ({ title, summary, trigger, children }: SettingsPopoverProps) => (
	<Popover modal={false}>
		<Tooltip>
			<PopoverTrigger asChild>
				<TooltipTrigger asChild>{trigger}</TooltipTrigger>
			</PopoverTrigger>
			<TooltipContent sideOffset={2}>{summary || title}</TooltipContent>
		</Tooltip>
		<ComponentVariantProvider variant="glass">
			<PopoverContent align="end" aria-label={title} className="w-[320px] max-w-[calc(100vw-2rem)] p-0">
				<div className="border-b border-secondary-border px-3 py-2 text-sm font-medium text-primary-fg">
					{title}
				</div>
				<div className="max-h-[60vh] overflow-y-auto px-3 py-2.5">{children}</div>
			</PopoverContent>
		</ComponentVariantProvider>
	</Popover>
);
