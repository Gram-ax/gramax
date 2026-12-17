import { useRouter } from "@core/Api/useRouter";
import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import { useGotoRevision } from "@ext/git/actions/Revisions/logic/hooks/useGotoRevision";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import { useRevisionCatalogStore } from "@ext/git/actions/Revisions/logic/store/RevisionCatalogStore";
import getCommitOidFromPathname from "@ext/git/actions/Revisions/logic/utils/getCommitOidFromPathname";
import type { RevisionBarInfo } from "@ext/git/core/Diff/components/DiffNavigationBar";
import type { GitVersionDataSet } from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitVersionData from "@ext/git/core/model/GitVersionData";
import { useCallback, useEffect, useMemo, useState } from "react";

const commitCache = new Map<string, GitVersionData | null>();

export const clearRevisionBarCacheForTests = () => {
	commitCache.clear();
};

const cacheKey = (catalogName: string, oid: string) => `${catalogName}:${oid}`;

const findInStore = (
	oid: string,
	revisions: GitVersionData[] | null,
	compare: { from: GitVersionData; to: GitVersionData } | null,
): GitVersionData | undefined => {
	if (compare?.from?.oid === oid) return compare.from;
	if (compare?.to?.oid === oid) return compare.to;
	return revisions?.find((item) => item.oid === oid);
};

export const useRevisionBarInfo = (): { info: RevisionBarInfo; onExit: () => void } | null => {
	const isRevision = useIsRevision();
	const router = useRouter();
	const apiUrlCreator = useApiUrlCreator();
	const gotoRevision = useGotoRevision();
	const catalogName = useCatalogPropsStore((state) => extractCatalogName(state.data?.name));
	const { revisions, revisionsCompare } = useRevisionCatalogStore((state) => ({
		revisions: state.revisions,
		revisionsCompare: state.revisionsCompare,
	}));

	const scopeOid = useMemo(
		() =>
			isRevision
				? (getCommitOidFromPathname(router?.query?.scope) ?? getCommitOidFromPathname(router?.path) ?? null)
				: null,
		[isRevision, router?.path, router?.query?.scope],
	);

	const oids = useMemo(() => {
		if (!scopeOid) return [];
		return Array.isArray(scopeOid) ? Array.from(new Set(scopeOid)) : [scopeOid];
	}, [scopeOid]);

	const [fetched, setFetched] = useState<Record<string, GitVersionData | null>>({});

	const resolve = useCallback(
		(oid: string): GitVersionData | undefined =>
			findInStore(oid, revisions, revisionsCompare) ??
			(catalogName ? (commitCache.get(cacheKey(catalogName, oid)) ?? undefined) : undefined) ??
			fetched[oid] ??
			undefined,
		[catalogName, fetched, revisions, revisionsCompare],
	);

	const missingOids = useMemo(
		() =>
			oids.filter((oid) => {
				if (findInStore(oid, revisions, revisionsCompare)) return false;
				if (catalogName && commitCache.has(cacheKey(catalogName, oid))) return false;
				return !(oid in fetched);
			}),
		[catalogName, fetched, oids, revisions, revisionsCompare],
	);

	useEffect(() => {
		if (!catalogName || !apiUrlCreator || !missingOids.length) return;
		let cancelled = false;

		void Promise.all(
			missingOids.map(async (oid) => {
				try {
					const res = await FetchService.fetch<GitVersionDataSet>(
						apiUrlCreator.getVersionControlRevisionsUrl(oid, 1),
						JSON.stringify({}),
						undefined,
						undefined,
						false,
					);
					if (!res.ok) return [oid, null] as const;
					const data = await res.json();
					const item = data?.data?.[0] ?? null;
					return [oid, item] as const;
				} catch {
					return [oid, null] as const;
				}
			}),
		).then((results) => {
			if (cancelled) return;
			const next: Record<string, GitVersionData | null> = {};
			for (const [oid, item] of results) {
				commitCache.set(cacheKey(catalogName, oid), item);
				next[oid] = item;
			}
			if (Object.keys(next).length) setFetched((prev) => ({ ...prev, ...next }));
		});

		return () => {
			cancelled = true;
		};
	}, [apiUrlCreator, catalogName, missingOids]);

	const onExit = useCallback(() => {
		void gotoRevision("HEAD");
	}, [gotoRevision]);

	const info = useMemo<RevisionBarInfo | null>(() => {
		if (!scopeOid) return null;
		if (Array.isArray(scopeOid)) {
			const [oldOid, newOid] = scopeOid;
			const oldData = resolve(oldOid);
			const newData = resolve(newOid);
			return {
				kind: "compare",
				oldOid,
				newOid,
				oldTimestamp: oldData?.timestamp,
				newTimestamp: newData?.timestamp,
			};
		}
		const data = resolve(scopeOid);
		return {
			kind: "commit",
			oid: scopeOid,
			authorName: data?.author?.name,
			timestamp: data?.timestamp,
		};
	}, [resolve, scopeOid]);

	if (!info) return null;
	return { info, onExit };
};
