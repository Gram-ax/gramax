import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import {
	buildDiffTreeItems,
	type DiffTreeItem,
	serviceRowsStartId,
} from "@ext/git/core/Diff/components/Changes/diffTreeItems";
import { Overview } from "@ext/git/core/Diff/components/Changes/Overview";
import { useDiffExtendedMode } from "@ext/git/core/Diff/components/store/DiffExtendedModeStore";
import { isDiffEntryVisible } from "@ext/git/core/Diff/logic/utils/visibleDiffEntries";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { type RestoreItem, type RestoreState, rowsUnder } from "@ext/git/core/RestoreFromRevision/restoreState";
import t from "@ext/localization/locale/translate";
import CommentCount from "@ext/markdown/elements/comment/edit/components/CommentCount";
import { useGetTotalCommentsByPathname } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@ui-kit/Tooltip";
import {
	Tree,
	TreeActions,
	TreeIndicator,
	TreeIndicatorBar,
	TreeLabel,
	TreeMeta,
	TreeRow,
	TreeTrailing,
} from "@ui-kit/Tree";
import { useMemo, useState } from "react";

const STATUS_LABELS = {
	[FileStatus.new]: "diff.type.added",
	[FileStatus.delete]: "diff.type.deleted",
	[FileStatus.modified]: "diff.type.modified",
	[FileStatus.rename]: "diff.type.breadcrumb",
} as const;

const REVISIONS_TREE_TITLE_OFFSET = 8;

export type RevisionsRestore = {
	getState: (entry: DiffFlattenTreeAnyItem, rowsBelow: DiffFlattenTreeAnyItem[]) => RestoreState;
	onRestore: (items: RestoreItem[]) => void;
};

type RevisionsDiffTreeProps = {
	entries: DiffFlattenTreeAnyItem[];
	onOpen: (entry: DiffFlattenTreeAnyItem) => void;
	restore?: RevisionsRestore;
};

type RevisionsDiffTreeRowProps = {
	item: DiffTreeItem;
	depth: number;
	isActive: boolean;
	onOpen: (entry: DiffFlattenTreeAnyItem) => void;
	restore?: RevisionsRestore;
	rowsBelow?: DiffFlattenTreeAnyItem[];
};

type RestoreActionProps = {
	entry: DiffFlattenTreeAnyItem;
	rowsBelow: DiffFlattenTreeAnyItem[];
	restore: RevisionsRestore;
};

const RestoreAction = ({ entry, rowsBelow, restore }: RestoreActionProps) => {
	const state = restore.getState(entry, rowsBelow);
	if (state.kind === "hidden") return null;
	const enabled = state.kind === "enabled";

	return (
		<TreeActions>
			<TooltipIconButton
				className="shrink-0"
				data-qa="qa-restore-from-revision"
				disabled={!enabled}
				disabledReason={enabled ? undefined : t(`git.restore.disabled.${state.reason}`)}
				icon="reply"
				onClick={(event) => {
					event.stopPropagation();
					if (enabled) restore.onRestore(state.items);
				}}
				size="xs"
				tooltip={t(enabled && state.items.length > 1 ? "git.restore.tooltip-section" : "git.restore.tooltip")}
				variant="text"
			/>
		</TreeActions>
	);
};

const RevisionsDiffTreeRow = ({
	item,
	depth,
	isActive,
	onOpen,
	restore,
	rowsBelow = [],
}: RevisionsDiffTreeRowProps) => {
	const isGroup = item.variant === "group";
	const entry = item.entry;
	const overview = entry.type === "node" ? null : entry.overview;
	const statusLabel = overview && STATUS_LABELS[overview.status];
	const pathname = entry.type === "item" ? entry.pathname : null;
	const commentsCount = useGetTotalCommentsByPathname(pathname);

	return (
		<TreeRow
			depth={depth}
			isActive={isActive}
			isGroup={isGroup}
			item={item}
			onClick={isGroup ? undefined : () => onOpen(entry)}
			titleOffset={REVISIONS_TREE_TITLE_OFFSET}
		>
			{item.accentColor && statusLabel && (
				<TreeIndicator>
					<TooltipProvider>
						<Tooltip>
							<TooltipTrigger asChild>
								<TreeIndicatorBar color={item.accentColor} />
							</TooltipTrigger>
							<TooltipContent side="right">{t(statusLabel)}</TooltipContent>
						</Tooltip>
					</TooltipProvider>
				</TreeIndicator>
			)}
			<TreeLabel icon={item.icon} muted={item.isService}>
				{item.title}
			</TreeLabel>
			{!isGroup && overview && (
				<TreeTrailing>
					{restore && <RestoreAction entry={entry} restore={restore} rowsBelow={rowsBelow} />}
					<CommentCount className="ml-1" count={commentsCount} />
					<TreeMeta>
						<Overview {...overview} />
					</TreeMeta>
				</TreeTrailing>
			)}
		</TreeRow>
	);
};

export const RevisionsDiffTree = ({ entries, onOpen, restore }: RevisionsDiffTreeProps) => {
	const [activePath, setActivePath] = useState<string>();
	const extendedMode = useDiffExtendedMode();
	const visibleEntries = useMemo(
		() => (entries ?? []).filter((entry) => isDiffEntryVisible(entry, extendedMode)),
		[entries, extendedMode],
	);
	const { items } = useMemo(() => buildDiffTreeItems(visibleEntries), [visibleEntries]);
	const serviceRowsStart = serviceRowsStartId(items);
	const rowsBelowOf = useMemo(
		() => new Map(visibleEntries.map((entry, index) => [entry, rowsUnder(visibleEntries, index)])),
		[visibleEntries],
	);

	const handleOpen = (entry: DiffFlattenTreeAnyItem) => {
		if (entry.type === "node") return;
		setActivePath(entry.filepath.new);
		onOpen(entry);
	};

	return (
		<Tree className="px-2 py-1" items={items}>
			{({ item, depth }) => (
				<div className={item.id === serviceRowsStart ? "pt-2" : undefined}>
					<RevisionsDiffTreeRow
						depth={depth}
						isActive={item.id === activePath}
						item={item}
						onOpen={handleOpen}
						restore={restore}
						rowsBelow={rowsBelowOf.get(item.entry) ?? []}
					/>
				</div>
			)}
		</Tree>
	);
};
