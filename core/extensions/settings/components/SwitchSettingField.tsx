import SettingField, { type SettingFieldProps } from "@ext/settings/components/SettingField";
import { Switch } from "@ui-kit/Switch";

type SwitchSettingFieldProps = Omit<SettingFieldProps, "control" | "layout" | "controlWidth"> & {
	/** value the switch shows while the setting has none stored yet */
	fallbackValue?: boolean;
};

const SwitchSettingField = ({ fallbackValue = false, ...rest }: SwitchSettingFieldProps) => (
	<SettingField
		{...rest}
		control={({ field }) => (
			<Switch
				checked={field.value ?? fallbackValue}
				onBlur={field.onBlur}
				onCheckedChange={field.onChange}
				ref={field.ref}
				size="sm"
			/>
		)}
		controlWidth="auto"
	/>
);

export default SwitchSettingField;
