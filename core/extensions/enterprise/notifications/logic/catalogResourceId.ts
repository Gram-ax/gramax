import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type GitStorage from "@ext/git/core/GitStorage/GitStorage";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";

export const catalogResourceId = async (catalog: Pick<ContextualCatalog, "repo">): Promise<string | null> => {
	const storage = catalog.repo.storage;
	if (!storage || !isGitSourceType(await storage.getType())) return null;
	const gitStorage = storage as GitStorage;
	return `${await gitStorage.getGroup()}/${await gitStorage.getName()}`;
};
