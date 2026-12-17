import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import t from "@ext/localization/locale/translate";
import {
	type SettingDefinition,
	SettingsFormField,
	SettingsRow,
	type SettingsRowProps,
	settingsLabelClassName,
} from "@ext/settings/components/shared";
import type { ReactNode } from "react";
import type { ControllerRenderProps, FieldPath } from "react-hook-form";
import { CATALOG_SETTINGS, type CatalogSettingId } from "../logic/catalogSettingsRegistry";

type RowLook = Pick<SettingsRowProps, "layout" | "controlWidth">;

const useSettingTexts = (id: CatalogSettingId) => {
	const entry: SettingDefinition = CATALOG_SETTINGS[id];
	return { title: t(entry.title), description: entry.description && t(entry.description) };
};

type CatalogSettingRowProps = RowLook & {
	id: CatalogSettingId;
	control: ReactNode;
	hideText?: boolean;
	descriptionSuffix?: ReactNode;
};

export const CatalogSettingRow = ({ id, control, hideText, descriptionSuffix, ...look }: CatalogSettingRowProps) => {
	const { title, description } = useSettingTexts(id);

	return (
		<SettingsRow
			{...look}
			control={control}
			description={
				!hideText &&
				description && (
					<>
						{description}
						{descriptionSuffix}
					</>
				)
			}
			label={!hideText && <span className={settingsLabelClassName}>{title}</span>}
			settingId={id}
		/>
	);
};

type FieldName = Extract<CatalogSettingId, FieldPath<FormData>>;

type CatalogSettingFieldProps<Name extends FieldName> = RowLook & {
	id: Name;
	required?: boolean;
	descriptionSuffix?: ReactNode;
	messageAction?: ReactNode;
	render: (field: ControllerRenderProps<FormData, Name>) => ReactNode;
};

export const CatalogSettingField = <Name extends FieldName>({
	id,
	descriptionSuffix,
	...props
}: CatalogSettingFieldProps<Name>) => {
	const { title, description } = useSettingTexts(id);

	return (
		<SettingsFormField<FormData, Name>
			{...props}
			description={
				description && (
					<>
						{description}
						{descriptionSuffix}
					</>
				)
			}
			name={id}
			title={title}
		/>
	);
};
