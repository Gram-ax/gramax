import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import { DiffStatusIndicator } from "@ext/git/core/Diff/components/Changes/DiffStatusIndicator";
import type { DiffTreeItem } from "@ext/git/core/Diff/components/Changes/diffTreeItems";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { getDiscardPaths } from "@ext/git/core/GitPublish/logic/getDiscardPaths";
import { isSelectableEntry } from "@ext/git/core/GitPublish/logic/isSelectableEntry";
import t from "@ext/localization/locale/translate";
import { confirmSkipHotKey } from "@ui-kit/ConfirmPopover";
import { TreeActions, TreeCheckbox, TreeIcon, TreeMeta, TreeRow, TreeTitle, TreeTrailing } from "@ui-kit/Tree";
import { useState } from "react";
import { PUBLISH_TREE_TITLE_OFFSET } from "../constants";
import { DiscardConfirm } from "./DiscardConfirm";
import { PublishFileMeta } from "./PublishFileMeta";

export type PublishTreeRowProps = {
	item: DiffTreeItem;
	depth: number;
	isActive: boolean;
	canDiscard: boolean;
	isSelected: (entry: DiffFlattenTreeAnyItem) => boolean;
	onSelect: (entry: DiffFlattenTreeAnyItem, checked: boolean) => void;
	onOpen: (entry: DiffFlattenTreeAnyItem) => void;
	onDiscard: (entry: DiffFlattenTreeAnyItem) => Promise<unknown>;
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
}: PublishTreeRowProps) => {
	const isGroup = item.variant === "group";
	const isSelectable = isSelectableEntry(item.entry);
	const overview = item.entry.type === "node" ? null : item.entry.overview;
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
			{item.accentColor && overview && <DiffStatusIndicator color={item.accentColor} status={overview.status} />}
			<TreeCheckbox label={item.title} />
			<TreeIcon icon={item.icon} />
			<TreeTitle>{item.title}</TreeTitle>
			{!isGroup && (
				<TreeTrailing>
					{overview && (
						<TreeMeta>
							<PublishFileMeta overview={overview} />
						</TreeMeta>
					)}
					{canDiscard && (
						<TreeActions isPinned={isConfirmingDiscard}>
							<DiscardConfirm
								count={new Set(getDiscardPaths(item.entry)).size}
								onConfirm={() => onDiscard(item.entry)}
								onOpenChange={setIsConfirmingDiscard}
							>
								<TooltipIconButton
									className="shrink-0 h-auto p-0"
									hotKey={confirmSkipHotKey()}
									icon="reply"
									onClick={(event) => event.stopPropagation()}
									size="sm"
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
