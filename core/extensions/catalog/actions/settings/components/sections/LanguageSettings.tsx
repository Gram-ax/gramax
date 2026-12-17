import { FORM_DATA_QA } from "@ext/catalog/actions/propsEditor/consts/form";
import { useFormSelectValues } from "@ext/catalog/actions/propsEditor/hooks/useFormSelectValues";
import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import t from "@ext/localization/locale/translate";
import { SettingsGroup } from "@ext/settings/components/shared";
import { useSetting } from "@ext/settings/logic/hooks";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { renderTruncatedTag, TagInput } from "@ui-kit/TagInput";
import type { UseFormReturn } from "react-hook-form";
import { CatalogSettingField } from "../CatalogSettingRow";

const DOCS = {
	multilang: {
		ru: "https://gram.ax/resources/docs/catalog/multilanguage",
		en: "https://gram.ax/resources/docs/en/catalog/multilanguage",
	},
	versions: {
		ru: "https://gram.ax/resources/docs/catalog/versioning",
		en: "https://gram.ax/resources/docs/en/catalog/versioning",
	},
};

const MoreLink = ({ href }: { href: string }) => (
	<a className="pl-1 !text-[color:var(--color-link)]" href={href} rel="noopener noreferrer" target="_blank">
		{t("more")}
	</a>
);

export const LanguageSettings = ({ form }: { form: UseFormReturn<FormData> }) => {
	const { languages } = useFormSelectValues();
	const [language] = useSetting("general.language");
	const docs = (topic: keyof typeof DOCS) => (language === "ru" ? DOCS[topic].ru : DOCS[topic].en);

	return (
		<>
			<SettingsGroup
				description={
					<>
						{t("multilang.description")}
						<MoreLink href={docs("multilang")} />
					</>
				}
				title={t("multilang.name")}
			>
				<CatalogSettingField
					controlWidth="field"
					id="language"
					layout="inline"
					render={(field) => (
						<Select onValueChange={(value) => field.onChange(value || "")} value={field.value || ""}>
							<SelectTrigger
								data-qa={FORM_DATA_QA.LANGUAGE}
								disabled={!!form.formState.defaultValues?.language}
								onClear={field.value ? () => field.onChange("") : undefined}
							>
								<SelectValue placeholder={t("forms.catalog-edit-props.props.language.placeholder")} />
							</SelectTrigger>
							<SelectContent>
								{languages.map(({ value, children }) => (
									<SelectItem data-qa={FORM_DATA_QA.CLICKABLE} key={value} value={value}>
										{children}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					)}
				/>
			</SettingsGroup>
			<SettingsGroup
				description={
					<>
						{t("versions.description")}
						<MoreLink href={docs("versions")} />
					</>
				}
				title={t("versions.name")}
			>
				<CatalogSettingField
					id="versions"
					render={(field) => (
						<TagInput
							onChange={(values) => field.onChange(values)}
							placeholder={t("forms.catalog-edit-props.props.versions.placeholder")}
							renderOption={renderTruncatedTag}
							value={field.value || []}
						/>
					)}
				/>
			</SettingsGroup>
		</>
	);
};
