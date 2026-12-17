import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import useWatch from "@core-ui/hooks/useWatch";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import BranchUpdaterService, {
	type OnBranchUpdateListener,
} from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import PublishChangesProvider from "@ext/git/core/GitPublish/PublishChangesProvider";
import type { FileStatus } from "@ext/Watchers/model/FileStatus";
import { useCallback, useEffect, useRef, useState } from "react";

export type UsePublishDiffEntries = {
	diffTree?: DiffTree;
	isEntriesLoading: boolean;
	isEntriesReady: boolean;

	resetDiffTree: () => void;
};

const usePublishDiffEntries = ({ autoUpdate }: { autoUpdate?: boolean }): UsePublishDiffEntries => {
	const apiUrlCreator = useApiUrlCreator();
	const catalogName = useCatalogPropsStore((state) => state.data.name);

	const [diffTree, setDiffTree] = useState<DiffTree>(null);
	const [diffTreeStatus, setDiffTreeStatus] = useState<Map<string, FileStatus>>(null);
	const [isEntriesLoading, setIsEntriesLoading] = useState(false);
	const [isEntriesReady, setIsEntriesReady] = useState(false);

	const apiUrlCreatorRef = useRef<ApiUrlCreator>(apiUrlCreator);
	apiUrlCreatorRef.current = apiUrlCreator;

	const gitStatus = GitIndexService.getStatus();
	const gitStatusRef = useRef(gitStatus);
	gitStatusRef.current = gitStatus;
	const requestIdRef = useRef(0);
	const loadingTimeoutRef = useRef<ReturnType<typeof setTimeout>>(null);

	const clearLoadingTimeout = useCallback(() => {
		if (!loadingTimeoutRef.current) return;
		clearTimeout(loadingTimeoutRef.current);
		loadingTimeoutRef.current = null;
	}, []);

	// Publish only the tree loaded for the current index while open so the toolbar badge never flashes stale data on reopen.
	useEffect(() => {
		PublishChangesProvider.value =
			autoUpdate && diffTree && diffTreeStatus === gitStatus ? diffTree.data : undefined;
	}, [autoUpdate, diffTree, diffTreeStatus, gitStatus]);

	useEffect(() => {
		return () => {
			requestIdRef.current++;
			clearLoadingTimeout();
			PublishChangesProvider.value = undefined;
		};
	}, [clearLoadingTimeout]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: It is recreated when changing the catalog - for example, when opening a link from a browser
	const request = useCallback(async () => {
		const requestId = ++requestIdRef.current;
		const statusAtRequest = gitStatusRef.current;
		clearLoadingTimeout();
		loadingTimeoutRef.current = setTimeout(() => {
			loadingTimeoutRef.current = null;
			if (requestId === requestIdRef.current) setIsEntriesLoading(true);
		}, 150);

		const url = apiUrlCreatorRef.current.getVersionControlDiffTreeUrl("HEAD");
		const res = await FetchService.fetch<DiffTree>(url);

		if (requestId !== requestIdRef.current) return;
		clearLoadingTimeout();

		if (res.ok) {
			const data = await res.json();
			if (requestId !== requestIdRef.current) return;
			setDiffTree(data);
			setDiffTreeStatus(statusAtRequest);
			setIsEntriesReady(true);
		} else {
			setDiffTree(null);
			setDiffTreeStatus(null);
		}

		setIsEntriesLoading(false);
	}, [catalogName, clearLoadingTimeout]);

	useWatch(() => {
		if (!autoUpdate) return;
		if (!gitStatus?.size) {
			requestIdRef.current++;
			clearLoadingTimeout();
			setIsEntriesLoading(false);
			setDiffTree(null);
			setDiffTreeStatus(null);
			return;
		}
		void request();
	}, [gitStatus, request, autoUpdate, clearLoadingTimeout]);

	useEffect(() => {
		if (!autoUpdate) return;

		const onUpdateBranch: OnBranchUpdateListener = (_, caller) => {
			if (caller === OnBranchUpdateCaller.Init) return;
			void request();
		};

		BranchUpdaterService.addListener(onUpdateBranch);
		return () => BranchUpdaterService.removeListener(onUpdateBranch);
	}, [autoUpdate, request]);

	const resetDiffTree = useCallback(() => request(), [request]);

	return { diffTree, isEntriesLoading, isEntriesReady, resetDiffTree };
};

export default usePublishDiffEntries;
