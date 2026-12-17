import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";

export type SettingsSearchInputProps = {
	value: string;
	placeholder: string;
	onChange: (value: string) => void;
};

export const SettingsSearchInput = ({ value, placeholder, onChange }: SettingsSearchInputProps) => (
	<Input
		aria-label={placeholder}
		onChange={(event) => onChange(event.target.value)}
		placeholder={placeholder}
		showClearIcon
		startIcon={<Icon className="text-muted" icon="search" />}
		value={value}
	/>
);
