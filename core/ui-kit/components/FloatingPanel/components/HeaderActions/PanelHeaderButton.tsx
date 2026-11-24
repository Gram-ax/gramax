import { Button } from "@ui-kit/Button";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { FloatingIconButton, type FloatingIconButtonProps } from "../FloatingIconButton";
import { PanelHeaderCollapsible } from "./PanelHeaderCollapsible";

export interface PanelHeaderButtonProps {
	icon: IconCode;
	label: string;
	onClick: () => void;
	disabled?: boolean;
	count?: number;
	showLabel?: boolean;
	size?: FloatingIconButtonProps["size"];
	"data-testid"?: string;
}

export const PanelHeaderButton = (props: PanelHeaderButtonProps) => (
	<PanelHeaderCollapsible
		indicator={!!props.count}
		inline={<InlineButton {...props} />}
		measured={props.showLabel}
		menu={<MenuButton {...props} />}
	/>
);

const InlineButton = ({ icon, label, onClick, disabled, count, showLabel, size, ...rest }: PanelHeaderButtonProps) => {
	if (showLabel)
		return (
			<Button
				className="text-muted font-normal"
				data-testid={rest["data-testid"]}
				disabled={disabled}
				onClick={onClick}
				size="xs"
				startIcon={icon}
				variant="ghost"
			>
				{label}
			</Button>
		);

	return (
		<div className="relative">
			<FloatingIconButton
				aria-label={label}
				data-testid={rest["data-testid"]}
				disabled={disabled}
				icon={icon}
				onClick={onClick}
				size={size}
				tooltip={label}
			/>
			{!!count && (
				<span className="pointer-events-none absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-status-error px-1 text-center text-[10px] font-semibold leading-4 text-white">
					{count}
				</span>
			)}
		</div>
	);
};

const MenuButton = ({ icon, label, onClick, disabled, count, ...rest }: PanelHeaderButtonProps) => (
	<DropdownMenuItem data-testid={rest["data-testid"]} disabled={disabled} onSelect={onClick}>
		<Icon icon={icon} />
		{label}
		{!!count && <span className="ml-auto text-xs text-muted">{count}</span>}
	</DropdownMenuItem>
);
