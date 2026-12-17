import FetchService from "@core-ui/ApiServices/FetchService";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useDiffExtendedMode } from "@ext/git/core/Diff/components/store/DiffExtendedModeStore";
import { countVisibleEntries } from "@ext/git/core/Diff/logic/utils/visibleDiffEntries";
import type { PublishChangesCount } from "@ext/git/core/GitPublish/logic/countPublishChanges";
import { usePublishChanges } from "@ext/git/core/GitPublish/PublishChangesProvider";
import type { FileStatus } from "@ext/Watchers/model/FileStatus";
import { useEffect, useMemo, useRef } from "react";
import { create } from "zustand";

const ZERO_COUNT: PublishChangesCount = { simple: 0, extended: 0 };

type PublishChangesCountState = {
	catalogName: string | undefined;
	syncedStatus: Map<string, FileStatus> | null;
	counts: PublishChangesCount;
};

const usePublishChangesCountStore = create<PublishChangesCountState>(() => ({
	catalogName: undefined,
	syncedStatus: null,
	counts: ZERO_COUNT,
}));

// Shared across desktop and mobile PublishButton instances so a single index update triggers one request.
let inFlightKey: { catalogName: string; status: Map<string, FileStatus> } | null = null;
let lastRequestId = 0;

export const resetPublishChangesCountStore = () => {
	inFlightKey = null;
	lastRequestId++;
	usePublishChangesCountStore.setState({ catalogName: undefined, syncedStatus: null, counts: ZERO_COUNT });
};

export const usePublishChangesCount = ({
	isPanelOpen,
	isRevision,
}: {
	isPanelOpen: boolean;
	isRevision: boolean;
}): number => {
	const apiUrlCreator = useApiUrlCreator();
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const gitStatus = GitIndexService.getStatus();
	const extendedMode = useDiffExtendedMode();
	const publishChanges = usePublishChanges();

	const storedCatalogName = usePublishChangesCountStore((state) => state.catalogName);
	const storedCounts = usePublishChangesCountStore((state) => state.counts);

	const prevPublishChangesRef = useRef<typeof publishChanges>(undefined);
	const gitStatusRef = useRef(gitStatus);
	gitStatusRef.current = gitStatus;

	const liveCounts = useMemo<PublishChangesCount | null>(() => {
		if (!isPanelOpen || publishChanges === undefined) return null;
		return {
			simple: countVisibleEntries(publishChanges, false),
			extended: countVisibleEntries(publishChanges, true),
		};
	}, [isPanelOpen, publishChanges]);

	useEffect(() => {
		if (!isPanelOpen || publishChanges === undefined) {
			prevPublishChangesRef.current = undefined;
			return;
		}
		if (!liveCounts || !catalogName || publishChanges === prevPublishChangesRef.current) return;
		prevPublishChangesRef.current = publishChanges;
		inFlightKey = null;
		lastRequestId++;
		usePublishChangesCountStore.setState({
			catalogName,
			syncedStatus: gitStatusRef.current,
			counts: liveCounts,
		});
	}, [isPanelOpen, publishChanges, liveCounts, catalogName]);

	useEffect(() => {
		if (isRevision || !catalogName || !gitStatus.size) {
			inFlightKey = null;
			lastRequestId++;
			const state = usePublishChangesCountStore.getState();
			if (
				state.catalogName !== catalogName ||
				state.syncedStatus !== gitStatus ||
				state.counts.simple !== 0 ||
				state.counts.extended !== 0
			) {
				usePublishChangesCountStore.setState({
					catalogName,
					syncedStatus: gitStatus,
					counts: ZERO_COUNT,
				});
			}
			return;
		}

		if (isPanelOpen) return;

		const state = usePublishChangesCountStore.getState();
		if (state.catalogName !== catalogName) {
			usePublishChangesCountStore.setState({
				catalogName,
				syncedStatus: null,
				counts: ZERO_COUNT,
			});
		}

		if (state.catalogName === catalogName && state.syncedStatus === gitStatus) return;
		if (inFlightKey?.catalogName === catalogName && inFlightKey.status === gitStatus) return;

		const requestId = ++lastRequestId;
		inFlightKey = { catalogName, status: gitStatus };
		const url = apiUrlCreator.getVersionControlPublishChangesCountUrl();

		void (async () => {
			try {
				const res = await FetchService.fetchInBackground<PublishChangesCount>(url);
				if (requestId !== lastRequestId || !res.ok) return;
				const data = await res.json();
				if (requestId !== lastRequestId) return;
				usePublishChangesCountStore.setState({
					catalogName,
					syncedStatus: gitStatus,
					counts: { simple: data.simple ?? 0, extended: data.extended ?? 0 },
				});
			} finally {
				if (requestId === lastRequestId) inFlightKey = null;
			}
		})();
	}, [isRevision, isPanelOpen, catalogName, gitStatus, apiUrlCreator]);

	if (isRevision || !catalogName || !gitStatus.size) return 0;
	if (liveCounts) return extendedMode ? liveCounts.extended : liveCounts.simple;
	if (storedCatalogName !== catalogName) return 0;
	return extendedMode ? storedCounts.extended : storedCounts.simple;
};
