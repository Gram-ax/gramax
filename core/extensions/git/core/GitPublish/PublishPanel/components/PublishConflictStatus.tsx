import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import { RequestStatus, useDeferApi } from "@core-ui/hooks/useApi";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { getEditorStore } from "@core-ui/stores/EditorStore";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type { PublishArticleConflict } from "@ext/git/core/GitPublish/PublishHealthcheck";
import conflictTargets from "@ext/git/core/GitPublish/PublishPanel/components/conflictTargets";
import type { BulkGitConflictResolution } from "@ext/markdown/elements/gitConflict/edit/logic/resolveUnresolvedGitConflicts";
import { useCallback, useMemo } from "react";
import { PublishConflictStatusRow } from "./PublishConflictStatusRow";

type PublishConflictStatusProps = {
	conflicts: PublishArticleConflict[];
	entries?: DiffFlattenTreeAnyItem[];
	onResolved: () => Promise<void>;
};

export const PublishConflictStatus = ({ conflicts, entries, onResolved }: PublishConflictStatusProps) => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const { call: resolveAllConflicts, status: resolveAllStatus } = useDeferApi<void>({
		url: (api) => api.resolveAllArticleConflictsUrl(),
	});

	const targets = useMemo(() => conflictTargets(conflicts, entries), [conflicts, entries]);

	const resolveEveryConflict = useCallback(
		async (resolution: BulkGitConflictResolution) => {
			await getEditorStore().flushUpdate?.();
			await resolveAllConflicts({ opts: { body: { resolution }, parse: "json" } });
			await Promise.all([onResolved(), ArticleUpdaterService.update(getApiUrlCreator())]);
		},
		[onResolved, resolveAllConflicts, getApiUrlCreator],
	);

	if (targets.length === 0) return null;

	return (
		<PublishConflictStatusRow
			isResolving={resolveAllStatus === RequestStatus.Loading}
			onResolveAll={(resolution) => void resolveEveryConflict(resolution)}
			total={targets.length}
		/>
	);
};
