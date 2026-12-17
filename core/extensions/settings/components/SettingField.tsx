import { SettingsFormField } from "@ext/settings/components/shared";
import type { LevelName } from "@ext/settings/logic/settings";
import type { ReactNode } from "react";
import type { ControllerFieldState, ControllerRenderProps, FieldValues } from "react-hook-form";
import SettingResetButton from "./SettingResetButton";

export interface SettingFieldProps {
	name: string;
	title: string;
	description?: ReactNode;
	required?: boolean;
	layout?: "inline" | "stacked";
	controlWidth?: "auto" | "field";
	control: (props: {
		field: ControllerRenderProps<FieldValues, string>;
		fieldState: ControllerFieldState;
	}) => ReactNode;
	/** settings schema key used for reset; defaults to `name` (true at the app level) */
	settingKey?: string;
	resetLevel?: Extract<LevelName, "app" | "workspace">;
	/** show the per-field reset-to-default button (default: true) */
	withReset?: boolean;
}

const SettingField = ({
	settingKey,
	resetLevel = "app",
	withReset = true,
	name,
	layout = "inline",
	controlWidth = "field",
	control,
	...rest
}: SettingFieldProps) => (
	<SettingsFormField<FieldValues, string>
		{...rest}
		controlWidth={controlWidth}
		labelSuffix={
			withReset ? (
				<SettingResetButton level={resetLevel} name={name} settingKey={settingKey ?? name} />
			) : undefined
		}
		layout={layout}
		name={name}
		render={(field, fieldState) => control({ field, fieldState })}
	/>
);

export default SettingField;
