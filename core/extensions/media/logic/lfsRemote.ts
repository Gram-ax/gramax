import parseStorageUrl from "@core/utils/parseStorageUrl";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { basicAuthorization, isRepositoryPath, type LfsRemote, lfsBatchUrl } from "@ext/media/stream";

export interface CatalogRemote {
	protocol: "http" | "https";
	host: string;
	repo: string;
}

export const catalogRemote = (storageUrl: string): CatalogRemote | null => {
	const { protocol, domain, group, name } = parseStorageUrl(storageUrl);
	if ((protocol !== "http" && protocol !== "https") || !domain || !group || !name) return null;
	const repo = `${group}/${name}`;
	return isRepositoryPath(repo) ? { protocol, host: domain.toLowerCase(), repo } : null;
};

// As the app's own git sends them (`lfs.rs`, `git2-lfs`): GitLab takes an OAuth token only under `oauth2`.
export const gitLfsRemote = (remote: CatalogRemote, source: GitSourceData | null): LfsRemote => {
	const headers: Record<string, string> = { "x-git-username": source?.gitServerUsername || "git" };
	if (source?.token) {
		headers.Authorization = basicAuthorization("oauth2", source.token);
		headers["x-private-token"] = source.token;
	}
	if (source?.protocol) headers["x-protocol"] = source.protocol;
	return { batchUrl: lfsBatchUrl(`${remote.protocol}://${remote.host}/${remote.repo}`), headers };
};
