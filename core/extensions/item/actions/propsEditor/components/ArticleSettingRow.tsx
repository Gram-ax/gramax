import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import {
	SettingsFormField,
	type SettingsFormFieldProps,
	SettingsRow,
	type SettingsRowProps,
	settingsLabelClassName,
} from "@ext/settings/components/shared";
import type { ReactNode } from "react";
import type { FieldPath } from "react-hook-form";
import { ARTICLE_SETTINGS, type ArticleSettingId } from "../logic/articleSettingsRegistry";

type FieldName = Extract<ArticleSettingId, FieldPath<PropsEditorFormValues>>;

const useSettingTexts = (id: ArticleSettingId) => {
	const entry = ARTICLE_SETTINGS[id];
	return { title: t(entry.title), description: "description" in entry ? t(entry.description) : undefined };
};

type ArticleSettingFieldProps<Name extends FieldName> = Omit<
	SettingsFormFieldProps<PropsEditorFormValues, Name>,
	"name" | "title" | "description"
> & { id: Name };

export const ArticleSettingField = <Name extends FieldName>({ id, ...props }: ArticleSettingFieldProps<Name>) => {
	const { title, description } = useSettingTexts(id);
	return (
		<SettingsFormField<PropsEditorFormValues, Name> {...props} description={description} name={id} title={title} />
	);
};

type ArticleSettingRowProps = Pick<SettingsRowProps, "layout" | "controlWidth"> & {
	id: ArticleSettingId;
	control: ReactNode;
	title?: string;
	description?: string;
};

export const ArticleSettingRow = ({ id, control, title, description, ...look }: ArticleSettingRowProps) => {
	const texts = useSettingTexts(id);
	return (
		<SettingsRow
			{...look}
			control={control}
			description={description ?? texts.description}
			label={<span className={settingsLabelClassName}>{title ?? texts.title}</span>}
			settingId={id}
		/>
	);
};
