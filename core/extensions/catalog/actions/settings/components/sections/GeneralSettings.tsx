import {
	LogoPickerField,
	type LogoState,
	useCatalogLogoFields,
} from "@ext/catalog/actions/propsEditor/components/UploadCatalogLogo";
import { FORM_DATA_QA } from "@ext/catalog/actions/propsEditor/consts/form";
import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import t from "@ext/localization/locale/translate";
import { Input } from "@ui-kit/Input";
import { Switch } from "@ui-kit/Switch";
import { Textarea } from "@ui-kit/Textarea";
import type { ReactNode } from "react";
import { type UseFormReturn, useWatch } from "react-hook-form";
import { CatalogSettingField, CatalogSettingRow } from "../CatalogSettingRow";
import { CatalogStylePicker } from "../CatalogStylePicker";

export const GeneralSettings = ({ form, titleRetry }: { form: UseFormReturn<FormData>; titleRetry?: ReactNode }) => {
	const { useDark, setUseDark, handleLightChange, handleDarkChange } = useCatalogLogoFields(form);
	const darkLogo = useWatch({ control: form.control, name: "logo.dark" }) as LogoState;

	return (
		<>
			<CatalogSettingField
				controlWidth="field"
				id="title"
				layout="inline"
				messageAction={titleRetry}
				render={(field) => (
					<Input
						data-qa={FORM_DATA_QA.TITLE}
						placeholder={t("forms.catalog-edit-props.props.title.placeholder")}
						{...field}
					/>
				)}
				required
			/>
			<CatalogSettingField
				id="description"
				render={(field) => (
					<Textarea
						data-qa={FORM_DATA_QA.DESCRIPTION}
						placeholder={t("forms.catalog-edit-props.props.description.placeholder")}
						{...field}
					/>
				)}
			/>
			<CatalogSettingField
				controlWidth="field"
				id="style"
				layout="inline"
				render={(field) => <CatalogStylePicker onChange={field.onChange} value={field.value} />}
			/>
			<CatalogSettingField
				controlWidth="field"
				id="logo.light"
				layout="inline"
				render={(field) => <LogoPickerField onChange={handleLightChange} state={field.value as LogoState} />}
			/>
			<CatalogSettingRow
				control={
					<Switch
						checked={useDark}
						onCheckedChange={(checked) => {
							setUseDark(checked);
							if (!checked) form.setValue("logo.dark", null, { shouldDirty: true });
						}}
						size="sm"
					/>
				}
				id="logo.dark"
				layout="inline"
			/>
			{useDark && (
				<CatalogSettingRow
					control={<LogoPickerField onChange={handleDarkChange} state={darkLogo} />}
					controlWidth="field"
					id="logo.dark-file"
					layout="inline"
				/>
			)}
		</>
	);
};
