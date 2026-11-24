import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import t from "@ext/localization/locale/translate";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type StorageData from "@ext/storage/models/StorageData";

export const removeEnterpriseStorage = async (gesUrl: string, storageData: StorageData) => {
	const gitStorageData = storageData as GitStorageData;
	if (
		!gesUrl ||
		storageData.source.sourceType !== SourceType.gitLab ||
		!gesUrl.includes(gitStorageData.source.domain)
	)
		throw new DefaultError(t("enterprise.delete-resource.error"));

	const res = await new EnterpriseApi(gesUrl).deleteResource(
		gitStorageData.source.token,
		`${gitStorageData.group}/${gitStorageData.name}`,
	);
	if (!res) throw new DefaultError(t("enterprise.delete-resource.error"));
};
