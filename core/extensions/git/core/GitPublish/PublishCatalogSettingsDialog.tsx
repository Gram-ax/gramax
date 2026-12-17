import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import PublishFilesDialog from "@ext/git/core/GitPublish/PublishFilesDialog";
import t from "@ext/localization/locale/translate";

export type PublishCatalogSettingsDialogProps = { apiUrlCreator: ApiUrlCreator; files: string[] };

/** The catalog settings files waiting to be published, as repository paths. */
export const getCatalogSettingsChanges = async (apiUrlCreator: ApiUrlCreator): Promise<string[]> => {
	const res = await FetchService.fetch<string[]>(apiUrlCreator.getCatalogSettingsChanges());
	return res.ok ? await res.json() : [];
};

/** Shown after a Save in the catalog settings left files to publish: they reach others only with a publish. */
const PublishCatalogSettingsDialog = ({ apiUrlCreator, files }: PublishCatalogSettingsDialogProps) => (
	<PublishFilesDialog
		apiUrlCreator={apiUrlCreator}
		cancelText={t("git.publish.catalog-settings.cancel")}
		confirmText={t("git.publish.catalog-settings.publish")}
		description={t("git.publish.catalog-settings.description")}
		onSettled={() => ModalToOpenService.resetValue()}
		prepare={async () => ({ files, commitMessage: t("git.publish.catalog-settings.commit-message") })}
		title={t("git.publish.catalog-settings.title")}
	/>
);

export default PublishCatalogSettingsDialog;
