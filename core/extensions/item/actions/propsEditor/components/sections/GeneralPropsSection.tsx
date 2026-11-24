import Path from "@core/FileProvider/Path/Path";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import { useEditorUrl } from "@core-ui/hooks/useEditorUrl";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { SectionContainer } from "@ext/catalog/actions/propsEditor/components/Sections/SectionContainer";
import UrlInputControl from "@ext/item/actions/propsEditor/components/UrlInputControl";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import SectionHeader from "@ext/settings/components/SectionHeader";
import { FormField } from "@ui-kit/Form";
import { Input } from "@ui-kit/Input";
import { SwitchField } from "@ui-kit/Switch";
import { renderTruncatedTag, TagInput } from "@ui-kit/TagInput";
import { Textarea } from "@ui-kit/Textarea";
import { useMemo } from "react";
import type { UseFormReturn } from "react-hook-form";

interface GeneralPropsSectionProps {
	form: UseFormReturn<PropsEditorFormValues>;
	item: ClientArticleProps;
	itemLink: ItemLink;
	isCategory: boolean;
}

const useItemUrlPrefix = (itemLink: ItemLink, isCategory: boolean) => {
	const domain = useEditorUrl();

	return useMemo(() => {
		const parentLinkPath = new Path(itemLink.ref.path).parentDirectoryPath;
		const parentLinkPathValue = (isCategory ? parentLinkPath.parentDirectoryPath : parentLinkPath).value;

		return `${domain}${parentLinkPathValue.startsWith("/") ? parentLinkPathValue : `/${parentLinkPathValue}`}`;
	}, [domain, isCategory, itemLink.ref.path]);
};

const useIsFirstLevelItem = (item: ClientArticleProps) => {
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	// A logicPath reads `<catalog>/<...>`, so a first-level item is the one whose parent is the catalog itself.
	return new Path(item.logicPath).parentDirectoryPath.value === catalogName;
};

export const GeneralPropsSection = ({ form, item, itemLink, isCategory }: GeneralPropsSectionProps) => {
	const isUrlLocked = useCatalogPropsStore((state) => !!state.data?.behavior.lockedArticleUrl);
	const urlPrefix = useItemUrlPrefix(itemLink, isCategory);
	const isFirstLevel = useIsFirstLevelItem(item);
	const expanded = form.watch("expanded");

	return (
		<SectionContainer header={<SectionHeader title={t("forms.article-edit-props.tabs.general")} />}>
			<FormField
				control={({ field }) => (
					<Input
						data-qa={t("title")}
						placeholder={t("forms.article-edit-props.props.title.placeholder")}
						{...field}
						autoFocus
					/>
				)}
				description={t("forms.article-edit-props.props.title.description")}
				labelClassName="w-44"
				layout="vertical"
				name="title"
				title={t("forms.article-edit-props.props.title.name")}
			/>

			<FormField
				control={({ field }) => (
					<Textarea
						data-qa={t("forms.article-edit-props.props.description.name")}
						placeholder={t("forms.article-edit-props.props.description.placeholder")}
						rows={3}
						{...field}
					/>
				)}
				description={t("forms.article-edit-props.props.description.description")}
				labelClassName="w-44"
				layout="vertical"
				name="description"
				title={t("forms.article-edit-props.props.description.name")}
			/>

			<FormField
				control={({ field, fieldState }) => (
					<UrlInputControl
						data-qa="URL"
						disabled={isUrlLocked}
						error={fieldState.error?.message}
						placeholder={t("enter-value")}
						prefix={urlPrefix}
						{...field}
					/>
				)}
				description={t("forms.article-edit-props.props.url.description")}
				labelClassName="w-44"
				layout="vertical"
				name="fileName"
				title={t("forms.article-edit-props.props.url.name")}
			/>

			{isCategory && isFirstLevel && (
				<SwitchField
					alignment="right"
					checked={expanded === false}
					className="justify-between"
					description={<span>{t("forms.article-edit-props.props.expanded.description")}</span>}
					label={<span>{t("forms.article-edit-props.props.expanded.name")}</span>}
					onCheckedChange={(collapse) => form.setValue("expanded", !collapse, { shouldDirty: true })}
					size="sm"
				/>
			)}

			<FormField
				control={({ field }) => (
					<TagInput
						{...field}
						onChange={(newValues) => field.onChange(newValues.length === 0 ? undefined : newValues)}
						placeholder={t("forms.article-edit-props.props.searchPhrases.placeholder")}
						renderOption={renderTruncatedTag}
					/>
				)}
				description={t("forms.article-edit-props.props.searchPhrases.description")}
				labelClassName="w-44"
				layout="vertical"
				name="searchPhrases"
				title={t("forms.article-edit-props.props.searchPhrases.name")}
			/>
		</SectionContainer>
	);
};
