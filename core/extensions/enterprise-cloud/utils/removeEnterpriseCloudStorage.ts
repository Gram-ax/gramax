import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import t from "@ext/localization/locale/translate";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type StorageData from "@ext/storage/models/StorageData";

export const removeEnterpriseCloudStorage = async (gesCloudUrl: string, storageData: StorageData) => {
	const gitStorageData = storageData as GitStorageData;
	if (storageData.source.sourceType !== SourceType.gitLab || !gesCloudUrl.includes(gitStorageData.source.domain))
		throw new DefaultError(t("enterprise.delete-resource.error"));

	await new GesCloudApi(gesCloudUrl).deleteGitResources([`${gitStorageData.group}/${gitStorageData.name}`]);
};
