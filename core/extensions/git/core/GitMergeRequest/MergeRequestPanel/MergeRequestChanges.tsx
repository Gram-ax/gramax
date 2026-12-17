import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import useSetArticleDiffView from "@core-ui/hooks/diff/useSetArticleDiffView";
import { useDiffExtendedMode } from "@ext/git/core/Diff/components/store/DiffExtendedModeStore";
import { useDiffEntries } from "@ext/git/core/Diff/logic/hooks/useDiffEntries";
import { isDiffEntryVisible } from "@ext/git/core/Diff/logic/utils/visibleDiffEntries";
import type { CommitScope, TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { useScheduleConflict } from "@ext/git/core/GitMergeRequest/logic/schedule/useScheduleConflict";
import { useMergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import { PublishChangeCount } from "@ext/git/core/GitPublish/PublishPanel/components/PublishChangeCount";
import t from "@ext/localization/locale/translate";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { PanelLoader } from "@ui-kit/FloatingPanel";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MergeRequestConflictView } from "./MergeRequestConflictView";
import { MergeRequestSectionTitle } from "./MergeRequestSectionTitle";
import { MergeRequestTree } from "./MergeRequestTree";

// A commit scope switches the whole catalog to that commit, read-only.
const useOpenMergeRequestDiff = (sourceScope: CommitScope, deleteScope: TreeReadScope) => {
	const openLive = useSetArticleDiffView(undefined, deleteScope);
	const openAtCommit = useSetArticleDiffView(sourceScope, deleteScope);

	return useCallback(
		(entry: DiffFlattenTreeAnyItem) => {
			if (entry.type !== "item") return openAtCommit(entry);
			if (entry.livePathname) return openLive({ ...entry, pathname: entry.livePathname });
			if (entry.overview.status === FileStatus.delete) return openLive(entry);
			return openAtCommit(entry);
		},
		[openLive, openAtCommit],
	);
};

/** The branch the request conflicts with and its files; a file of it opens both versions instead of the diff. */
const useConflicts = (sourceBranch: string, openDiff: (entry: DiffFlattenTreeAnyItem) => void) => {
	const conflict = useScheduleConflict();
	const mainBranch = useMergeRequestStore((state) => state.mainBranch);
	const branch = conflict?.plan?.sourceBranch ?? mainBranch;
	const paths = useMemo(() => new Set(conflict?.paths), [conflict?.paths]);

	const open = useCallback(
		(entry: DiffFlattenTreeAnyItem) => {
			if (paths.size === 0 || entry.type === "node") return openDiff(entry);
			const path = [entry.filepath.new, entry.filepath.old].find((p) => paths.has(p));
			if (!path) return openDiff(entry);
			ArticleViewService.setView(
				() => <MergeRequestConflictView branch={branch} path={path} sourceBranch={sourceBranch} />,
				false,
			);
		},
		[paths, branch, sourceBranch, openDiff],
	);

	return { paths, branch, open };
};

export const MergeRequestChanges = ({
	targetRef,
	sourceBranch,
	onPathnamesChange,
}: {
	targetRef: string;
	sourceBranch: string;
	onPathnamesChange: (pathnames: string[]) => void;
}) => {
	const { changes, sourceScope } = useDiffEntries();
	const extendedMode = useDiffExtendedMode();
	const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
	const mergeBase = changes?.mergeBase;
	const deleteScope = useMemo<TreeReadScope>(
		() => (mergeBase ? { commit: mergeBase } : { reference: targetRef }),
		[mergeBase, targetRef],
	);
	const openDiff = useOpenMergeRequestDiff(sourceScope, deleteScope);
	const conflicts = useConflicts(sourceBranch, openDiff);
	const entries = useMemo(
		() => (changes?.data ?? []).filter((entry) => isDiffEntryVisible(entry, extendedMode)),
		[changes?.data, extendedMode],
	);

	useEffect(() => {
		onPathnamesChange(
			(changes?.data ?? []).reduce<string[]>((pathnames, entry) => {
				// Comments are keyed by the live article; the entries are read from the source branch commit
				if (entry.type !== "item") return pathnames;
				const pathname = entry.livePathname ?? entry.pathname;
				if (pathname) pathnames.push(pathname);
				return pathnames;
			}, []),
		);
	}, [changes?.data, onPathnamesChange]);

	if (!changes) return <PanelLoader size="md">{t("loading")}</PanelLoader>;

	return (
		// Squeezed by the open schedule section, the list may shrink to nothing, but not under its own header.
		<div className="flex min-h-7 flex-1 flex-col gap-1">
			<MergeRequestSectionTitle
				aside={
					<PublishChangeCount
						added={changes.overview?.added}
						deleted={changes.overview?.deleted}
						modified={changes.overview?.modified}
						showTotal
					/>
				}
				className="mx-2 shrink-0"
			>
				{t("git.merge-requests.diff")}
			</MergeRequestSectionTitle>
			<ScrollShadowContainer className="min-h-0 flex-1 px-2" ref={setScrollElement}>
				<MergeRequestTree
					conflictBranch={conflicts.branch}
					conflictPaths={conflicts.paths}
					entries={entries}
					onOpen={conflicts.open}
					scrollElement={scrollElement}
				/>
			</ScrollShadowContainer>
		</div>
	);
};
