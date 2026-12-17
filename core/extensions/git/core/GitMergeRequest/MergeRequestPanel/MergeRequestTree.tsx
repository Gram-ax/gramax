import { cn } from "@core-ui/utils/cn";
import { DiffStatusIndicator } from "@ext/git/core/Diff/components/Changes/DiffStatusIndicator";
import type { DiffTreeItem } from "@ext/git/core/Diff/components/Changes/diffTreeItems";
import { buildDiffTreeItems, serviceRowsStartId } from "@ext/git/core/Diff/components/Changes/diffTreeItems";
import ConflictIndicator from "@ext/git/core/GitConflict/components/ConflictIndicator";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { PublishFileMeta } from "@ext/git/core/GitPublish/PublishPanel/components/PublishFileMeta";
import t from "@ext/localization/locale/translate";
import { useVirtualizer } from "@tanstack/react-virtual";
import { flattenTreeItems, TREE_ROW_HEIGHT, TreeLabel, TreeMeta, TreeRow, TreeTrailing } from "@ui-kit/Tree";
import { useMemo } from "react";

const MergeRequestTreeRow = ({
	item,
	depth,
	onOpen,
	conflictPaths,
	conflictBranch,
}: {
	item: DiffTreeItem;
	depth: number;
	onOpen: (entry: DiffFlattenTreeAnyItem) => void;
	conflictPaths: ReadonlySet<string>;
	conflictBranch: string | null;
}) => {
	const isGroup = item.variant === "group";
	const overview = item.entry.type === "node" ? null : item.entry.overview;
	const hasConflict =
		item.entry.type !== "node" &&
		(conflictPaths.has(item.entry.filepath.new) || conflictPaths.has(item.entry.filepath.old));

	return (
		<TreeRow
			depth={depth}
			isGroup={isGroup}
			item={item}
			onClick={isGroup ? undefined : () => onOpen(item.entry)}
			titleOffset={8}
		>
			{item.accentColor && overview && <DiffStatusIndicator color={item.accentColor} status={overview.status} />}
			<TreeLabel icon={item.icon} muted={item.isService}>
				{item.title}
			</TreeLabel>
			{hasConflict && (
				<ConflictIndicator label={t("git.merge-requests.schedule.conflict.mark", { branch: conflictBranch })} />
			)}
			{overview && (
				<TreeTrailing>
					<TreeMeta>
						<PublishFileMeta overview={overview} />
					</TreeMeta>
				</TreeTrailing>
			)}
		</TreeRow>
	);
};

export const MergeRequestTree = ({
	entries,
	onOpen,
	scrollElement,
	conflictPaths,
	conflictBranch,
}: {
	entries: DiffFlattenTreeAnyItem[];
	onOpen: (entry: DiffFlattenTreeAnyItem) => void;
	scrollElement?: HTMLElement | null;
	/** Files that conflict with a plan or the main branch, marked as in the publish panel. */
	conflictPaths: ReadonlySet<string>;
	conflictBranch: string | null;
}) => {
	const { items } = useMemo(() => buildDiffTreeItems(entries), [entries]);
	const rows = useMemo(() => flattenTreeItems(items), [items]);
	const serviceRowsStart = serviceRowsStartId(items);
	const virtualizer = useVirtualizer({
		count: rows.length,
		estimateSize: () => TREE_ROW_HEIGHT,
		getItemKey: (index) => rows[index].item.id,
		getScrollElement: () => scrollElement ?? null,
		overscan: 8,
	});

	return (
		<div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
			{virtualizer.getVirtualItems().map((virtualRow) => {
				const { item, depth } = rows[virtualRow.index];

				return (
					<div
						className={cn("absolute left-0 top-0 w-full", item.id === serviceRowsStart && "pt-2")}
						data-index={virtualRow.index}
						key={virtualRow.key}
						ref={virtualizer.measureElement}
						style={{
							transform: `translateY(${virtualRow.start}px)`,
						}}
					>
						<MergeRequestTreeRow
							conflictBranch={conflictBranch}
							conflictPaths={conflictPaths}
							depth={depth}
							item={item}
							onOpen={onOpen}
						/>
					</div>
				);
			})}
		</div>
	);
};
