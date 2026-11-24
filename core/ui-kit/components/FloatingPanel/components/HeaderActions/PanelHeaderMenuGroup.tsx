import { DropdownMenu, DropdownMenuContent, DropdownMenuSeparator, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { CSSProperties, ReactNode } from "react";
import { FloatingTriggerButton } from "../FloatingTriggerButton";
import { PanelHeaderCollapsible } from "./PanelHeaderCollapsible";

export interface PanelHeaderMenuGroupProps {
	icon: IconCode;
	label: string;
	children: ReactNode;
	contentStyle?: CSSProperties;
	"data-testid"?: string;
}

export const PanelHeaderMenuGroup = (props: PanelHeaderMenuGroupProps) => (
	<PanelHeaderCollapsible
		inline={<InlineMenuGroup {...props} />}
		menu={({ first }) => (
			<>
				{!first && <DropdownMenuSeparator />}
				{props.children}
			</>
		)}
	/>
);

const InlineMenuGroup = ({ icon, label, children, contentStyle, ...rest }: PanelHeaderMenuGroupProps) => (
	<ComponentVariantProvider variant="glass">
		<DropdownMenu modal={false}>
			<Tooltip>
				<TooltipTrigger asChild>
					<DropdownMenuTrigger asChild>
						<FloatingTriggerButton aria-label={label} data-testid={rest["data-testid"]}>
							<Icon className="h-3.5 w-3.5" icon={icon} />
						</FloatingTriggerButton>
					</DropdownMenuTrigger>
				</TooltipTrigger>
				<TooltipContent side="bottom" style={contentStyle}>
					{label}
				</TooltipContent>
			</Tooltip>
			<DropdownMenuContent align="end" style={contentStyle}>
				{children}
			</DropdownMenuContent>
		</DropdownMenu>
	</ComponentVariantProvider>
);
