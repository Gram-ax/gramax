import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { FORM_DATA_QA } from "@ext/catalog/actions/propsEditor/consts/form";
import { useOpenExternalGitSourceButton } from "@ext/catalog/actions/propsEditor/logic/useOpenExternalGitSourceButton";
import t from "@ext/localization/locale/translate";
import { SettingsRow } from "@ext/settings/components/shared";
import getPartGitSourceDataByStorageName from "@ext/storage/logic/utils/getPartSourceDataByStorageName";
import { Button } from "@ui-kit/Button";
import { Input } from "@ui-kit/Input";
import { CatalogSettingField } from "../CatalogSettingRow";

export const RepositorySettings = ({ onClose, hideOpenInGit }: { onClose: () => void; hideOpenInGit?: boolean }) => {
	const sourceName = useCatalogPropsStore((state) => state.data?.sourceName);
	const { sourceType } = getPartGitSourceDataByStorageName(sourceName);
	const { gitButtonProps } = useOpenExternalGitSourceButton(onClose);

	return (
		<>
			<CatalogSettingField
				controlWidth="field"
				id="url"
				layout="inline"
				render={(field) => (
					<Input
						data-qa={FORM_DATA_QA.URL}
						placeholder={t("forms.catalog-edit-props.props.url.placeholder")}
						{...field}
						readOnly={!!sourceType}
					/>
				)}
			/>
			<CatalogSettingField
				controlWidth="field"
				id="docroot"
				layout="inline"
				render={(field) => (
					<Input
						placeholder={t("forms.catalog-edit-props.props.docroot.placeholder")}
						{...field}
						data-qa={FORM_DATA_QA.DOCROOT}
					/>
				)}
			/>
			{!hideOpenInGit && gitButtonProps.shouldRender && (
				<SettingsRow
					control={<Button type="button" variant="outline" {...gitButtonProps} />}
					settingId="open-in-git"
				/>
			)}
		</>
	);
};
