import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import parseStorageUrl from "@core/utils/parseStorageUrl";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type GitStorage from "@ext/git/core/GitStorage/GitStorage";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";

/** Where a catalog is cloned from — what a link to it names. `group` is null for a non-git storage. */
export type CatalogSource = { sourceName: string; group: string | null; name: string };

export const getCatalogSource = async (catalog: Catalog): Promise<CatalogSource | null> => {
	const storage = catalog?.repo?.storage;
	if (!storage) return null;
	const isGit = isGitSourceType(await storage.getType());
	return {
		sourceName: await storage.getSourceName(),
		group: isGit ? await (storage as GitStorage).getGroup() : null,
		name: await storage.getName(),
	};
};

/** Reads the source of the catalog folder `catalogName` from its git remote, without opening the workspace. */
export const readCatalogSource = async (fp: FileProvider, catalogName: string): Promise<CatalogSource | null> => {
	try {
		const git = new GitCommands(fp, new Path(catalogName));
		if (!(await git.hasRemote())) return null;
		const { domain, group, name } = parseStorageUrl(await git.getRemoteUrl());
		return { sourceName: domain, group, name };
	} catch {
		return null;
	}
};
