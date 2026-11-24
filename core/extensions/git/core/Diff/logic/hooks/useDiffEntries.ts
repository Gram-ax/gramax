import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import useWatch from "@core-ui/hooks/useWatch";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import { DiffEntriesLoadStage } from "@ext/git/core/Diff/components/Changes/DiffEntries";
import type GitBranchData from "@ext/git/core/GitBranch/model/GitBranchData";
import type { CommitScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import type { WithMergeBase } from "@ext/VersionControl/model/Diff";
import { useCallback, useEffect, useRef, useState } from "react";

export const useDiffEntries = () => {
	const apiUrlCreator = useApiUrlCreator();

	const [changes, setChanges] = useState<WithMergeBase<DiffTree>>(null);
	const [sourceScope, setSourceScope] = useState<CommitScope>(null);
	const [stage, setLoadStage] = useState(DiffEntriesLoadStage.NotLoaded);
	const gitStatus = GitIndexService.getStatus();
	const apiUrlCreatorRef = useRef<ApiUrlCreator>(apiUrlCreator);
	const mergeRequest = useRef<MergeRequest>(null);

	const requestChanges = useCallback((targetRef: string, sourceCommit: string | undefined) => {
		return (async () => {
			setLoadStage(DiffEntriesLoadStage.Loading);
			try {
				// A merge request shows what its branch has published: merge base → the branch head commit. Local
				// changes that are not published yet are not part of it, so the index is not read.
				const newScope: CommitScope = sourceCommit ? { commit: sourceCommit } : null;
				const url = apiUrlCreatorRef.current.getVersionControlDiffTreeUrl({ reference: targetRef }, newScope);
				const res = await FetchService.fetch<WithMergeBase<DiffTree>>(url);
				if (res.ok) {
					const data = await res.json();
					setChanges(data);
					setSourceScope(newScope);
					setLoadStage(DiffEntriesLoadStage.Ready);
				} else {
					setLoadStage(DiffEntriesLoadStage.NotLoaded);
				}
			} catch {
				setLoadStage(DiffEntriesLoadStage.NotLoaded);
			}
		})();
	}, []);

	useWatch(() => {
		apiUrlCreatorRef.current = apiUrlCreator;
	}, [apiUrlCreator]);

	useEffect(() => {
		const handler = (branch: GitBranchData, reason: OnBranchUpdateCaller) => {
			if (
				branch.mergeRequest &&
				(reason === OnBranchUpdateCaller.Init ||
					reason === OnBranchUpdateCaller.Checkout ||
					reason === OnBranchUpdateCaller.Publish) &&
				(stage === DiffEntriesLoadStage.Ready || stage === DiffEntriesLoadStage.Loading)
			) {
				mergeRequest.current = branch.mergeRequest;
				void requestChanges(branch.mergeRequest.targetBranchRef, branch.lastCommitOid);
			}
		};
		BranchUpdaterService.addListener(handler);
		return () => BranchUpdaterService.removeListener(handler);
	}, [requestChanges, stage]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	useEffect(() => {
		if (!mergeRequest.current) return;
		void requestChanges(mergeRequest.current.targetBranchRef, BranchUpdaterService.branch?.lastCommitOid);
	}, [gitStatus, requestChanges]);

	useEffect(() => {
		const handler = async () => {
			let mr = BranchUpdaterService.branch?.mergeRequest;
			if (!mr) {
				// A corrupt/partial repo makes getDraft throw — degrade to "no draft" silently.
				const url = apiUrlCreatorRef.current.getDraftMergeRequest();
				const res = await FetchService.fetch(url, undefined, undefined, undefined, false);
				mr = res.ok ? await res.json() : null;
			}
			if (!mr) return;
			mergeRequest.current = mr;
			await requestChanges(mr.targetBranchRef, BranchUpdaterService.branch?.lastCommitOid);
		};
		void handler();
	}, [requestChanges]);

	return {
		changes,
		sourceScope,
		stage,
	};
};
