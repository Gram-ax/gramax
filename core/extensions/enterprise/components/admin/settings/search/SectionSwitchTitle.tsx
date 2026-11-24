import { SwitchField } from "@ui-kit/Switch";

interface SectionSwitchTitleProps {
	title: string;
	checked: boolean;
	disabled: boolean;
	onCheckedChange: (checked: boolean) => void;
}

export const SectionSwitchTitle = ({ title, checked, disabled, onCheckedChange }: SectionSwitchTitleProps) => (
	<SwitchField
		alignment="right"
		checked={checked}
		className="gap-3"
		disabled={disabled}
		label={<span className="text-lg font-medium">{title}</span>}
		onCheckedChange={onCheckedChange}
		size="sm"
	/>
);
