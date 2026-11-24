import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import EnterpriseApi, {
	type CatalogRepositoryNameQuery,
	type CatalogRepositoryNameRequest,
} from "@ext/enterprise/EnterpriseApi";
import { getGesAccess } from "@ext/enterpriseCommon/logic/Catalog/getGesAccess";
import type { CatalogRepositoryNameResponse } from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import { getLocalCatalogRepositoryNames } from "@ext/enterpriseCommon/logic/Catalog/publishNewCatalog";
import { makeSourceApi } from "@ext/git/actions/Source/makeSourceApi";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import CatalogExistsError from "@ext/storage/models/CatalogExistsError";

const isNameFreeInGit = async (source: GitSourceData, group: string, name: string) => {
	try {
		const data: GitStorageData = { source, group, name };
		await makeSourceApi(source).assertStorageExist(data);
		return true;
	} catch (error) {
		if (error instanceof CatalogExistsError) return false;
		throw error;
	}
};

/**
 * An older GES has no repository-name endpoint. It has no default group either, so the title cannot be turned
 * into a name; a name typed into the group dialog is checked here, in the local catalogs and in GitLab.
 */
const resolveWithoutGes = async (
	source: GitSourceData,
	request: CatalogRepositoryNameRequest,
): Promise<CatalogRepositoryNameResponse> => {
	if (!("repositoryName" in request) || !request.group) return { group: null };

	const { group, repositoryName, localCatalogRepositoryNames } = request;
	const isLocal = localCatalogRepositoryNames.some((name) => name.toLowerCase() === repositoryName.toLowerCase());
	return {
		group,
		repositoryName,
		isRepositoryNameAlreadyExists: isLocal || !(await isNameFreeInGit(source, group, repositoryName)),
	};
};

export const resolveGesRepositoryName = async (
	app: Application,
	ctx: Context,
	oldCatalogName: string,
	query: CatalogRepositoryNameQuery,
): Promise<CatalogRepositoryNameResponse> => {
	const { gesUrl, source, token } = await getGesAccess(app, ctx);
	const request: CatalogRepositoryNameRequest = {
		...query,
		localCatalogRepositoryNames: getLocalCatalogRepositoryNames(app, oldCatalogName),
	};

	const answer = await new EnterpriseApi(gesUrl).getCatalogRepositoryName(token, request);
	return "supported" in answer ? resolveWithoutGes(source, request) : answer;
};
