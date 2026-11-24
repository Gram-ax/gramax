import DateComponent from "@components/Atoms/Date";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import RevisionOidCopy from "@ext/git/actions/Revisions/components/RevisionsTab/Helpers/RevisionOidCopy";
import {
	RevisionsDiffTree,
	type RevisionsRestore,
} from "@ext/git/actions/Revisions/components/RevisionsTab/RevisionsDiffTree";
import { useOpenRevisionEntry } from "@ext/git/actions/Revisions/logic/hooks/useOpenRevisionEntry";
import { useRestoreFromRevision } from "@ext/git/actions/Revisions/logic/hooks/useRestoreFromRevision";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import ScrollableDiffEntriesLayout from "@ext/git/core/Diff/components/Changes/ScrollableDiffEntriesLayout";
import { DiffCount } from "@ext/git/core/Diff/components/helpers/DiffCount";
import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type GitVersionData from "@ext/git/core/model/GitVersionData";
import { getRestoreState } from "@ext/git/core/RestoreFromRevision/restoreState";
import t, { pluralize } from "@ext/localization/locale/translate";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { editCatalogContentPermission } from "@ext/security/logic/Permission/Permissions";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { AvatarFallback, AvatarLabel, AvatarLabelAvatar, AvatarLabelTitle, getAvatarFallback } from "@ui-kit/Avatar";
import { Divider } from "@ui-kit/Divider";
import { Loader } from "@ui-kit/Loader";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useMemo, useRef } from "react";

interface RevisionsDiffViewProps {
	revision: string;
	commitData?: GitVersionData;
	diffTree: DiffTree;
	isDiffTreeLoading: boolean;
}

/**
 * "Return as it was before this change" for the rows of a commit card. Only where publishing is possible, and only for
 * a commit with one parent: the first commit has nothing before it, and a merge would take back a whole sync.
 */
const useRevisionRestore = (revision: string, diffTree: DiffTree, commitData?: GitVersionData): RevisionsRestore => {
	const { isDocportal, isStatic, isStaticCli } = usePlatform();
	const { isReadOnly } = PageDataContextService.value.conf;
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const workspacePath = WorkspaceService.current()?.path;
	const canEdit = PermissionService.useCheckPermission(
		editCatalogContentPermission,
		workspacePath,
		extractCatalogName(catalogName),
	);
	const index = GitIndexService.getStatus();
	// The server reads it from the live catalog: a page compared with a commit is read-only even where the catalog is not.
	const isLiveReadOnly = diffTree?.isCatalogReadOnly ?? isReadOnly;
	const onRestore = useRestoreFromRevision(revision, commitData?.timestamp);

	return useMemo(() => {
		const liveCatalogName = getCatalogNameWithoutCommitOid(catalogName ?? "");
		// A catalog opened on a commit is read-only and its index lists that commit, not the local changes.
		const isOnCommit = liveCatalogName !== catalogName;
		const canPublish = !isDocportal && !isStatic && !isStaticCli && !isLiveReadOnly && canEdit;
		const context = {
			canRestore: canPublish && commitData?.parents?.length === 1,
			hasConflicts: !isOnCommit && [...index.values()].includes(FileStatus.conflict),
			isUnpublished: (repoPath: string) => !isOnCommit && index.has(`${liveCatalogName}/${repoPath}`),
		};
		return { getState: (entry, rowsBelow) => getRestoreState(entry, context, rowsBelow), onRestore };
	}, [canEdit, catalogName, commitData, index, isLiveReadOnly, isDocportal, isStatic, isStaticCli, onRestore]);
};

const RevisionsDiffView = (props: RevisionsDiffViewProps) => {
	const { revision, commitData, diffTree, isDiffTreeLoading } = props;
	const scrollableRef = useRef<HTMLDivElement>(null);
	const containerRef = useRef<HTMLDivElement>(null);

	const openEntry = useOpenRevisionEntry(revision, commitData?.parents?.[0]);
	const restore = useRevisionRestore(revision, diffTree, commitData);

	const filesCount = pluralize(
		diffTree?.data?.length ?? 0,
		{
			one: t("files.one"),
			few: t("files.few"),
			many: t("files.many"),
		},
		false,
	);

	return (
		<div ref={containerRef}>
			<div className="flex items-baseline justify-between p-4 pb-2 w-full">
				<AvatarLabel className="min-w-0 overflow-hidden flex-shrink" size="xs">
					<AvatarLabelAvatar>
						<AvatarFallback uniqueId={commitData.author.email ?? ""}>
							{getAvatarFallback(commitData.author.name ?? commitData.author.email ?? "")}
						</AvatarFallback>
					</AvatarLabelAvatar>
					<AvatarLabelTitle className="min-w-0 overflow-hidden" size="sm">
						<TextOverflowTooltip className="align-bottom whitespace-nowrap">
							{commitData.author.name}
						</TextOverflowTooltip>
					</AvatarLabelTitle>
				</AvatarLabel>
				<DateComponent className="text-xs text-muted whitespace-nowrap ml-auto" date={commitData.timestamp} />
			</div>
			{commitData && (
				<div className="flex flex-col gap-2 px-4 pt-0 pb-3 overflow-hidden">
					<div className="flex items-center gap-2 justify-between">
						<TextOverflowTooltip className="text-sm font-normal">{commitData.summary}</TextOverflowTooltip>
						<RevisionOidCopy value={commitData?.oid}>{commitData?.oid?.slice(0, 7)}</RevisionOidCopy>
					</div>
				</div>
			)}
			<Divider />
			<div className="flex items-center gap-4 p-2 px-4 text-sm">
				<span className="font-medium text-xs text-muted uppercase">{t("git.merge-requests.diff")}</span>
				<DiffCount type="added">+{commitData?.stat?.added}</DiffCount>
				<DiffCount type="deleted">-{commitData?.stat?.deleted}</DiffCount>
				<div className="flex items-center text-muted gap-1 text-xs ml-auto">
					{diffTree?.data?.length} {filesCount}
				</div>
			</div>
			<Divider />
			<div className="text-xs">
				<ScrollableDiffEntriesLayout maxHeight="20vh" ref={scrollableRef}>
					{!isDiffTreeLoading ? (
						<RevisionsDiffTree entries={diffTree?.data ?? []} onOpen={openEntry} restore={restore} />
					) : (
						<Loader className="p-6" size="md">
							{t("loading")}
						</Loader>
					)}
				</ScrollableDiffEntriesLayout>
			</div>
		</div>
	);
};

export default RevisionsDiffView;
