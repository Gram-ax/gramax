import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type PathnameData from "@core/RouterPath/model/PathnameData";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import parseStorageUrl from "@core/utils/parseStorageUrl";
import { type CatalogSource, getCatalogSource } from "@ext/workspace/catalogSource";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type { CatalogCandidate } from "@ext/workspace/WorkspaceManager";

export enum PageDataType {
	article = "article",
	notFound = "notFound",
	home = "home",
}

const getPageDataByPathname = async (
	pathnameData: PathnameData,
	wm: WorkspaceManager,
): Promise<{ type: PageDataType; itemLogicPath?: string[] }> => {
	if (!wm.maybeCurrent()) return { type: PageDataType.home, itemLogicPath: pathnameData.itemLogicPath };

	if (RouterPathProvider.isLocal(pathnameData)) {
		if (await wm.getCatalogOrFindAtAnyWorkspace(pathnameData.catalogName))
			return { type: PageDataType.article, itemLogicPath: pathnameData.itemLogicPath };
		return { type: PageDataType.notFound };
	}
	// A short link (no host) names the managed storage of the workspace it is opened in — see `matchesLink`.
	if (!pathnameData.group || !pathnameData.repo) return { type: PageDataType.notFound };

	let itemLogicPath: string[];
	let catalog: Catalog;

	const startPath = wm.current().path();
	const linkMatcher = (candidate: CatalogCandidate) => matchesLink(candidate, pathnameData);
	// A same-named catalog in the current workspace keeps the notFound fallback (GXS-1938); another workspace is
	// switched to only for the catalog this link points to.
	const catalogByName = await wm.getCatalogOrFindAtAnyWorkspace(
		pathnameData.catalogName,
		(candidate) => candidate.workspace.path === startPath || linkMatcher(candidate),
	);
	if (catalogByName) {
		catalog = catalogByName;
		itemLogicPath = pathnameData.itemLogicPath;
	} else {
		const catalogByRepo = await wm.getCatalogOrFindAtAnyWorkspace(pathnameData.repo, linkMatcher);
		if (catalogByRepo) {
			catalog = catalogByRepo;
			itemLogicPath = pathnameData.repNameItemLogicPath;
		}
	}

	if (!catalog) return { type: PageDataType.home };
	const holder = wm.current();
	const isLinked = await matchesLink(
		{
			workspace: { path: holder.path(), config: await holder.config() },
			getSource: () => getCatalogSource(catalog),
		},
		pathnameData,
	);
	return isLinked ? { type: PageDataType.article, itemLogicPath } : { type: PageDataType.notFound };
};

/** Domain of the managed storage (GES / GES Cloud) a workspace is connected to, if any. */
export const getManagedStorageDomain = (config: Partial<WorkspaceConfig>): string | null => {
	const storageUrl = config?.enterprise?.gesUrl || config?.enterpriseCloud?.url;
	return storageUrl ? parseStorageUrl(storageUrl).domain : null;
};

/**
 * The one rule for "this catalog is the one the link points to". A short link has no host: it names the managed
 * storage of the workspace holding the catalog, so a manual clone in a non-managed workspace never matches it.
 */
export const matchesLink = async (candidate: CatalogCandidate, link: PathnameData): Promise<boolean> => {
	const sourceName = link.sourceName ?? getManagedStorageDomain(candidate.workspace.config);
	if (!sourceName) return false;
	const source: CatalogSource = await candidate.getSource();
	return (
		!!source &&
		source.sourceName === sourceName &&
		(source.group === null || source.group === link.group) &&
		source.name === link.repo
	);
};

export default getPageDataByPathname;
