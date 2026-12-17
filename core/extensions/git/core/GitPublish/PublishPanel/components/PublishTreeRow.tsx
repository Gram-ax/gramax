import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import { DiffStatusIndicator } from "@ext/git/core/Diff/components/Changes/DiffStatusIndicator";
import type { DiffTreeItem } from "@ext/git/core/Diff/components/Changes/diffTreeItems";
import { ConflictIndicator } from "@ext/git/core/GitConflict/components/ConflictIndicator";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type { ArticleProblem } from "@ext/git/core/GitPublish/articleCheck/articleCheck";
import { getDiscardPaths } from "@ext/git/core/GitPublish/logic/getDiscardPaths";
import { isSelectableEntry } from "@ext/git/core/GitPublish/logic/isSelectableEntry";
import t from "@ext/localization/locale/translate";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { confirmSkipHotKey } from "@ui-kit/ConfirmPopover";
import { TreeActions, TreeCheckbox, TreeLabel, TreeMeta, TreeRow, TreeTrailing } from "@ui-kit/Tree";
import { useState } from "react";
import { PUBLISH_TREE_TITLE_OFFSET } from "../constants";
import { DiscardConfirm } from "./DiscardConfirm";
import { PublishCheckBadge } from "./PublishCheckBadge";
import { PublishFileMeta } from "./PublishFileMeta";
import { PublishRowFileCount } from "./PublishRowFileCount";

export type PublishTreeRowProps = {
	item: DiffTreeItem;
	depth: number;
	isActive: boolean;
	canDiscard: boolean;
	isSelected: (entry: DiffFlattenTreeAnyItem) => boolean;
	onSelect: (entry: DiffFlattenTreeAnyItem, checked: boolean) => void;
	onOpen: (entry: DiffFlattenTreeAnyItem) => void;
	onDiscard: (entry: DiffFlattenTreeAnyItem) => Promise<unknown>;
	/** Problems the article check found in this file. */
	problems?: ArticleProblem[];
};

export const PublishTreeRow = ({
	item,
	depth,
	isActive,
	canDiscard,
	isSelected,
	onSelect,
	onOpen,
	onDiscard,
	problems,
}: PublishTreeRowProps) => {
	const isGroup = item.variant === "group";
	const isSelectable = isSelectableEntry(item.entry);
	const overview = item.entry.type === "node" ? null : item.entry.overview;
	const hasConflict = overview?.status === FileStatus.conflict;
	const [isConfirmingDiscard, setIsConfirmingDiscard] = useState(false);

	return (
		<TreeRow
			depth={depth}
			isActive={isActive}
			isGroup={isGroup}
			isSelected={isSelectable ? isSelected(item.entry) : undefined}
			item={item}
			onClick={isGroup ? undefined : () => onOpen(item.entry)}
			onSelect={isSelectable ? (checked) => onSelect(item.entry, checked) : undefined}
			titleOffset={PUBLISH_TREE_TITLE_OFFSET}
		>
			{overview && (item.accentColor || hasConflict) && (
				<DiffStatusIndicator color={item.accentColor ?? "transparent"} status={overview.status} />
			)}
			<TreeCheckbox label={item.title} />
			<TreeLabel icon={item.icon} muted={item.isService}>
				{item.title}
			</TreeLabel>
			{hasConflict && <ConflictIndicator />}
			{!isGroup && (
				<TreeTrailing>
					<PublishCheckBadge problems={problems} />
					<PublishRowFileCount entry={item.entry} />
					{overview && (
						<TreeMeta>
							<PublishFileMeta className={problems?.length ? "ml-1.5" : undefined} overview={overview} />
						</TreeMeta>
					)}
					{/* the panel takes the buttons away while it reloads the list, which it does after any change in
					the catalog; a confirmation already open stays, or it vanishes under the reader's pointer */}
					{(canDiscard || isConfirmingDiscard) && (
						<TreeActions isPinned={isConfirmingDiscard}>
							<DiscardConfirm
								count={new Set(getDiscardPaths(item.entry)).size}
								onConfirm={() => onDiscard(item.entry)}
								onOpenChange={setIsConfirmingDiscard}
							>
								<TooltipIconButton
									className="shrink-0"
									hotKey={confirmSkipHotKey()}
									icon="reply"
									onClick={(event) => event.stopPropagation()}
									size="xs"
									tooltip={t("git.discard.selected-file-arrow-tooltip")}
									variant="text"
								/>
							</DiscardConfirm>
						</TreeActions>
					)}
				</TreeTrailing>
			)}
		</TreeRow>
	);
};
