/** How a clone runs. Credentials are deliberately absent: they stay in `SourceData` and never travel with these. */
export type CloneOptions = {
	branch?: string;
	isBare?: boolean;
	skipLfsPull?: boolean;
};

/**
 * What a clone was started with. A failed clone has its directory deleted, `.git` included, so this is the only record
 * of its remote a retry can use. No credentials: the client resolves the source by name, as every clone does.
 */
type CloneArgs = CloneOptions & {
	/** As `getUrlFromGitStorageData` renders it. */
	url: string;
	/** As `getStorageNameByData` names the source. */
	sourceName: string;
};

export default CloneArgs;
