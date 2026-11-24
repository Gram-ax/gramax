import type Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import getPageDataByPathname, {
	getManagedStorageDomain,
	matchesLink,
	PageDataType,
} from "@core/RouterPath/logic/getPageDataByPathname";
import type PathnameData from "@core/RouterPath/model/PathnameData";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type { CatalogCandidate } from "@ext/workspace/WorkspaceManager";
import { parsePathCandidates } from "./parsePathCandidates";

type ResolvedPath = {
	pageData: Awaited<ReturnType<typeof getPageDataByPathname>>;
	pathnameData: PathnameData;
};

const addManagedStorage = (pathnameData: PathnameData, storageDomain: string | null): PathnameData =>
	!pathnameData.sourceName && pathnameData.group && pathnameData.repo && storageDomain
		? { ...pathnameData, sourceName: storageDomain }
		: pathnameData;

// The page is resolved by the link as written (a short one stays host-less, see `matchesLink`); the returned
// `pathnameData` carries the managed storage of the starting workspace for the clone flow.
const resolveCandidate = async (
	pathnameData: PathnameData,
	wm: WorkspaceManager,
	storageDomain: string | null,
): Promise<ResolvedPath> => ({
	pageData: await getPageDataByPathname(pathnameData, wm),
	pathnameData: addManagedStorage(pathnameData, storageDomain),
});

/**
 * Parses a URL as both the short enterprise form and the legacy full form when they are ambiguous,
 * then returns the variant that matches a catalog in the current workspace.
 */
export const resolvePageDataByPathname = async (
	path: string[] | string | Path,
	wm: WorkspaceManager,
): Promise<ResolvedPath> => {
	const storageDomain = getManagedStorageDomain(await wm.maybeCurrent()?.config());
	const candidates = parsePathCandidates(path);
	const resolved: ResolvedPath[] = [];
	for (const candidate of candidates) {
		const result = await resolveCandidate(candidate, wm, storageDomain);
		if (result.pageData.type === PageDataType.article) return result;
		resolved.push(result);
	}

	// An unresolved short URL without managed storage belongs to GES, not an external repository.
	if (!storageDomain && candidates.length > 1)
		return { pageData: { type: PageDataType.home }, pathnameData: candidates[0] };

	return resolved.find(({ pageData }) => pageData.type === PageDataType.notFound) ?? resolved[0];
};

/**
 * Finds the catalog an editor link points to — across workspaces, switching to the one that holds it — without
 * resolving the page. Same rule as page resolution (`matchesLink`), so both land in the same workspace.
 */
export const findLinkedCatalog = async (path: string[] | string | Path, wm: WorkspaceManager): Promise<Catalog> => {
	for (const candidate of parsePathCandidates(path)) {
		if (!candidate.group || !candidate.repo) continue;
		const matches = (catalogCandidate: CatalogCandidate) => matchesLink(catalogCandidate, candidate);

		const catalog =
			(candidate.catalogName && (await wm.getCatalogOrFindAtAnyWorkspace(candidate.catalogName, matches))) ||
			(await wm.getCatalogOrFindAtAnyWorkspace(candidate.repo, matches));
		if (catalog) return catalog;
	}
	return null;
};
