import { useRouter } from "@core/Api/useRouter";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import FetchService from "@core-ui/ApiServices/FetchService";
import useWatch from "@core-ui/hooks/useWatch";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import BranchUpdaterService, {
	type OnBranchUpdateListener,
} from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import { PublishEmitter } from "@ext/git/actions/Publish/logic/PublishEmitter";
import {
	revisionCatalogStore,
	useRevisionCatalogStore,
} from "@ext/git/actions/Revisions/logic/store/RevisionCatalogStore";
import { getNewCommitOidFromPathname } from "@ext/git/actions/Revisions/logic/utils/getCommitOidFromPathname";
import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type { GitVersionDataSet } from "@ext/git/core/GitVersionControl/GitVersionControl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface UseRevisionsCatalogTabProps {
	show: boolean;
	setShow: (show: boolean) => void;
}

export const useRevisionsCatalogTab = ({ show, setShow }: UseRevisionsCatalogTabProps) => {
	const router = useRouter();

	const {
		revision,
		diffTree,
		revisions,
		reachedFirstCommit,
		filters,
		setDiffTree,
		setRevision,
		setRevisions,
		setReachedFirstCommit,
		setStatus,
		setRevisionsCompare,
		setCompareDiffTree,
		resetStore,
		setCatalogName,
	} = useRevisionCatalogStore((state) => ({
		revision: state.revision,
		diffTree: state.diffTree,
		revisions: state.revisions,
		reachedFirstCommit: state.reachedFirstCommit,
		setRevision: state.setRevision,
		setDiffTree: state.setDiffTree,
		setRevisions: state.setRevisions,
		setReachedFirstCommit: state.setReachedFirstCommit,
		filters: state.filter,
		setStatus: state.setStatus,
		setRevisionsCompare: state.setRevisionsCompare,
		setCompareDiffTree: state.setCompareDiffTree,
		resetStore: state.reset,
		setCatalogName: state.setCatalogName,
	}));

	const [latestCommitOid, setLatestCommitOid] = useState<string>(null);
	const [isDiffTreeLoading, setIsDiffTreeLoading] = useState(false);
	const [showDiff, setShowDiff] = useState(false);
	const catalogName = useCatalogPropsStore((state) => state?.data?.name?.split(":")?.[0]?.split("~")?.[0]);
	const abortControllerRef = useRef<AbortController>(null);
	const diffTreeOidRef = useRef<string>(null);

	const apiUrlCreator = useApiUrlCreator();
	const apiUrlCreatorRef = useRef(apiUrlCreator);

	useWatch(() => {
		apiUrlCreatorRef.current = apiUrlCreator;
	}, [apiUrlCreator]);

	const requestDiffTree = useCallback(
		async (oid: string, parentOid?: string) => {
			if (abortControllerRef.current) abortControllerRef.current.abort();
			const controller = new AbortController();
			abortControllerRef.current = controller;
			diffTreeOidRef.current = oid;

			setIsDiffTreeLoading(true);
			const oldScope = parentOid ? { commit: parentOid } : "HEAD";

			// Adding delay to avoid flickering

			const [res] = await Promise.all([
				await FetchService.fetch<DiffTree>(
					apiUrlCreatorRef.current.getVersionControlDiffTreeUrl(oldScope, { commit: oid }),
					undefined,
					undefined,
					undefined,
					undefined,
					undefined,
					controller.signal,
				),
				new Promise((resolve) => setTimeout(resolve, 250)),
			]);
			// A card hovered later owns the tree now: this one's rows would be restored from the other commit.
			if (controller.signal.aborted) return;
			setIsDiffTreeLoading(false);
			if (!res.ok) {
				diffTreeOidRef.current = null;
				return;
			}
			const data = await res.json();
			if (controller.signal.aborted) return;
			setDiffTree(data);
		},
		[setDiffTree],
	);

	const getRevisions = useCallback(
		async (from?: string, depth = 51) => {
			// Can fire with no resolvable catalog, e.g. opening the History panel on a page reached
			// via history navigation whose catalog no longer exists ("Каталог не найден") — nothing
			// to list, and the backend would otherwise be asked for a null catalogName.
			if (!catalogName) return [];

			const newFilters = { ...filters, pathspecs: filters?.articles?.map((a) => a.path) };
			delete newFilters.articles;
			if (!newFilters.pathspecs?.length) delete newFilters.pathspecs;

			const res = await FetchService.fetch<GitVersionDataSet>(
				apiUrlCreatorRef.current.getVersionControlRevisionsUrl(from, depth),
				JSON.stringify(newFilters),
			);
			if (!res.ok) return [];
			const data = await res.json();
			setReachedFirstCommit(data.reachedFirstCommit);
			return data.data;
		},
		[setReachedFirstCommit, filters, catalogName],
	);

	const requestMore = useCallback(
		async (lastRevision: string) => {
			const newRevisions = await getRevisions(lastRevision);
			setRevisions([...(revisions ?? []), ...newRevisions]);
		},
		[getRevisions, revisions, setRevisions],
	);

	const onCompareClick = useCallback(
		(oid: string) => {
			const revisionData = revisions?.find((r) => r.oid === oid);
			if (!revisionData) return;

			const revisionsCompare = revisionCatalogStore.getState().revisionsCompare;
			const { from, to } = revisionsCompare ?? {};

			let newFrom = from;
			let newTo = to;

			if (from?.oid === oid) newFrom = null;
			else if (to?.oid === oid) newTo = null;
			else if (!from) newFrom = revisionData;
			else newTo = revisionData;

			setRevisionsCompare({ from: newFrom, to: newTo });
		},
		[revisions, setRevisionsCompare],
	);

	const onRevisionClick = useCallback(
		(oid: string) => {
			if (!oid) return;
			const status = revisionCatalogStore.getState().status;
			if (status === "comparing") return onCompareClick(oid);

			const isSameRevision = revision?.oid === oid;
			setRevision(oid);
			setShowDiff(true);
			if (isSameRevision && diffTreeOidRef.current !== oid) {
				const revisionData = revisions?.find((r) => r.oid === oid);
				if (revisionData) void requestDiffTree(revisionData.oid, revisionData.parents?.[0]);
			}
		},
		[setRevision, revision, revisions, requestDiffTree, onCompareClick],
	);

	const fetchHeadCommitOid = useCallback(async (): Promise<string | null> => {
		if (!catalogName) return null;

		const res = await FetchService.fetch<GitVersionDataSet>(
			apiUrlCreatorRef.current.getVersionControlRevisionsUrl(undefined, 1),
			JSON.stringify({}),
		);
		if (!res.ok) return null;
		const data = await res.json();
		return data.data?.[0]?.oid ?? null;
	}, [catalogName]);

	const loadRevisions = useCallback(
		async (selectFirstRevision: boolean) => {
			const [newRevisions, headOid] = await Promise.all([getRevisions(), fetchHeadCommitOid()]);
			if (selectFirstRevision || !latestCommitOid) setLatestCommitOid(headOid);

			if ((selectFirstRevision || !revision) && newRevisions?.[0]) {
				const path = router.path;
				const commitOid = getNewCommitOidFromPathname(path) ?? newRevisions[0].oid;
				setRevision(commitOid);
			}

			setRevisions(newRevisions);
		},
		[getRevisions, fetchHeadCommitOid, latestCommitOid, revision, router.path, setRevision, setRevisions],
	);

	const onOpen = useCallback(async () => {
		if (revisions) return;
		await loadRevisions(false);
	}, [loadRevisions, revisions]);

	const onClose = useCallback(async () => {
		diffTreeOidRef.current = null;
		setRevision(null);
		setDiffTree(null);
		setCompareDiffTree(null);
		setIsDiffTreeLoading(false);
		setShowDiff(false);
		setRevisionsCompare(null);
		setStatus("default");
	}, [setRevision, setDiffTree, setCompareDiffTree, setStatus, setRevisionsCompare]);

	const reset = useCallback(
		(closePanel = true) => {
			if (closePanel) setShow(false);
			diffTreeOidRef.current = null;
			setLatestCommitOid(null);
			resetStore();
			setIsDiffTreeLoading(false);
			setShowDiff(false);
			if (!closePanel && show) void loadRevisions(true);
		},
		[setShow, resetStore, show, loadRevisions],
	);

	useEffect(() => {
		const onUpdate: OnBranchUpdateListener = (_, caller) => {
			const callers = [
				OnBranchUpdateCaller.Checkout,
				OnBranchUpdateCaller.CheckoutToNewCreatedBranch,
				OnBranchUpdateCaller.Publish,
			];
			if (!callers.includes(caller)) return;
			reset(false);
		};
		BranchUpdaterService.addListener(onUpdate);
		return () => BranchUpdaterService.removeListener(onUpdate);
	}, [reset]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	useEffect(() => {
		const previousCatalogName = revisionCatalogStore.getState().catalogName;
		if (!catalogName) {
			// Catalog became unresolvable (e.g. navigated via history into a page without one) —
			// drop any stale revisionsCompare/diffTree so a still-mounted compare view can't fire
			// a diff request against the previous catalog with a null catalogName.
			if (previousCatalogName) {
				setLatestCommitOid(null);
				reset();
			}
			return;
		}
		if (previousCatalogName === catalogName) return;
		setCatalogName(catalogName);
		if (!previousCatalogName) return;
		setLatestCommitOid(null);
		reset();
	}, [catalogName]);

	useEffect(() => {
		// const syncToken = SyncService.events.on("finish", async ({ syncData }) => {
		// 	if (!syncData.isVersionChanged) return;

		// 	setRevisions(null);
		// 	setReachedFirstCommit(false);

		// 	const [beforeRevisions, afterRevisions, freshRevisions] = await Promise.all([
		// 		getRevisions(syncData.before, 1),
		// 		getRevisions(syncData.after, 1),
		// 		getRevisions(),
		// 	]);

		// 	setLatestCommitOid(freshRevisions?.[0]?.oid);
		// 	setRevisions(freshRevisions);

		// 	const fromRevision = beforeRevisions?.[0];
		// 	const toRevision = afterRevisions?.[0];
		// 	if (!fromRevision || !toRevision) return;

		// 	setRevisionsCompare({ from: fromRevision, to: toRevision });
		// 	setStatus("comparing");
		// 	setShow(true);
		// });

		const onPublishFinish = async () => {
			const freshRevision = await getRevisions(undefined, 1);
			if (!freshRevision?.[0]) return;
			setLatestCommitOid(freshRevision?.[0]?.oid);
		};

		const publishToken = PublishEmitter.events.on("finish", onPublishFinish);
		return () => {
			// SyncService.events.off(syncToken);
			PublishEmitter.events.off(publishToken);
		};
	}, [getRevisions]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: needs for opening/closing tab
	useEffect(() => {
		if (show) void onOpen();
		else void onClose();
	}, [show]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: needs for updating diff tree
	useEffect(() => {
		if (!revision || !showDiff) return;
		void requestDiffTree(revision.oid, revision.parents?.[0]);
	}, [revision, showDiff]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: setters and getRevisions are stable
	useEffect(() => {
		if (!show) return;
		setRevisions(null);
		setReachedFirstCommit(false);
		void getRevisions().then((newRevisions) => {
			setRevisions(newRevisions);
		});
	}, [filters]);

	// A revision lives either in the path (the catalog at a commit) or in the address's `scope` (the
	// same article on the live editor), and only one of the two is set.
	const selectedCommitOid = useMemo(() => {
		const pathnameData = RouterPathProvider.parsePath(router.path);
		const commitOid =
			getNewCommitOidFromPathname(router.query?.scope ?? "") ??
			getNewCommitOidFromPathname(pathnameData.catalogName);
		return commitOid ?? latestCommitOid;
	}, [latestCommitOid, router.path, router.query?.scope]);

	return {
		revision,
		revisions,
		diffTree,
		reachedFirstCommit,
		isDiffTreeLoading,
		showDiff,
		requestMore,
		onRevisionClick,
		selectedCommitOid,
	};
};
