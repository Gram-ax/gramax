import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { getLocalCatalogRepositoryNames } from "@ext/enterpriseCommon/logic/Catalog/publishNewCatalog";
import { makeSourceApi } from "@ext/git/actions/Source/makeSourceApi";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import CatalogExistsError from "@ext/storage/models/CatalogExistsError";

export const resolveGesCloudRepositoryName = async (
	app: Application,
	ctx: Context,
	oldCatalogName: string,
	repositoryName: string,
): Promise<{ taken: true } | { taken: false; group: string }> => {
	if (getLocalCatalogRepositoryNames(app, oldCatalogName).includes(repositoryName)) return { taken: true };

	const workspace = app.wm.current();
	const source = app.rp
		.getSourceDatas(ctx, workspace.path())
		.find((sourceData) => sourceData.sourceType === SourceType.gitLab) as GitSourceData;
	const gesCloudApi = new GesCloudApi((await app.enterpriseCloudManager.getConfig()).url);
	const { git } = await gesCloudApi.getCatalogInitData();

	const data: GitStorageData = { source, name: repositoryName, group: git.group };
	try {
		await makeSourceApi(source).assertStorageExist(data);
	} catch (error) {
		if (error instanceof CatalogExistsError) return { taken: true };
		throw error;
	}
	return { taken: false, group: git.group };
};
