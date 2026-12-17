import Path from "@core/FileProvider/Path/Path";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import { useEditorUrl } from "@core-ui/hooks/useEditorUrl";
import { buildShareUrl } from "@core-ui/hooks/useShareUrl";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { ArticleSettingField, ArticleSettingRow } from "@ext/item/actions/propsEditor/components/ArticleSettingRow";
import UrlInputControl from "@ext/item/actions/propsEditor/components/UrlInputControl";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { Input } from "@ui-kit/Input";
import { SettingsSection } from "@ui-kit/SettingsWindow";
import { Switch } from "@ui-kit/Switch";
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

		return buildShareUrl(domain, parentLinkPathValue);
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
		<SettingsSection
			description={t("forms.article-edit-props.tab-descriptions.general")}
			title={t("forms.article-edit-props.tabs.general")}
		>
			<ArticleSettingField
				controlWidth="field"
				id="title"
				layout="inline"
				render={(field) => (
					<Input
						data-qa={t("title")}
						placeholder={t("forms.article-edit-props.props.title.placeholder")}
						{...field}
						autoFocus
					/>
				)}
			/>
			<ArticleSettingField
				id="description"
				render={(field) => (
					<Textarea
						data-qa={t("forms.article-edit-props.props.description.name")}
						placeholder={t("forms.article-edit-props.props.description.placeholder")}
						rows={3}
						{...field}
					/>
				)}
			/>
			<ArticleSettingField
				id="fileName"
				render={(field, fieldState) => (
					<UrlInputControl
						data-qa="URL"
						disabled={isUrlLocked}
						error={fieldState.error?.message}
						placeholder={t("enter-value")}
						prefix={urlPrefix}
						{...field}
					/>
				)}
			/>
			{isCategory && isFirstLevel && (
				<ArticleSettingRow
					control={
						<Switch
							aria-label={t("forms.article-edit-props.props.expanded.name")}
							checked={expanded === false}
							onCheckedChange={(collapse) => form.setValue("expanded", !collapse, { shouldDirty: true })}
							size="sm"
						/>
					}
					id="expanded"
					layout="inline"
				/>
			)}
			<ArticleSettingField
				id="searchPhrases"
				render={(field) => (
					<TagInput
						{...field}
						placeholder={t("forms.article-edit-props.props.searchPhrases.placeholder")}
						renderOption={renderTruncatedTag}
					/>
				)}
			/>
		</SettingsSection>
	);
};
