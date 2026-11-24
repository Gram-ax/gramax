import { useCreateArticle } from "@ext/navigation/catalog/SidebarNavigation/hooks/useCreateArticle";
import { useInsertionLineState } from "@ext/navigation/catalog/SidebarNavigation/hooks/useInsertionLineState";
import { useItemDndState } from "@ext/navigation/catalog/SidebarNavigation/hooks/useItemDndState";
import { useNavigationItem } from "@ext/navigation/catalog/SidebarNavigation/hooks/useNavigationItem";
import {
	isUnnestableArticle,
	useNavigationTreeStore,
} from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { isGroupNode } from "@ext/navigation/catalog/SidebarNavigation/utils/isGroupNode";
import { memo, useCallback, useRef } from "react";
import { EditArticleItem } from "./EditArticleItem";
import { EditFolderItem } from "./EditFolderItem";

interface NavigationTreeItemProps {
	id: string;
	level: number;
	virtualized?: boolean;
}

const NavigationTreeItemInner = ({ id, level, virtualized = false }: NavigationTreeItemProps) => {
	const createArticle = useCreateArticle();
	const {
		data,
		children: childIds,
		open,
		isSelected,
		isMultiSelected,
		toggleExpanded,
		select,
	} = useNavigationItem(id);
	const itemRef = useRef<HTMLDivElement>(null);

	const dnd = useItemDndState(id);
	const isUnnestable = useNavigationTreeStore((s) => isUnnestableArticle(s, id));

	const isGroup = isGroupNode(data);
	const isFolder = isGroup || childIds.length > 0;
	const insertionLine = useInsertionLineState(id, level, isFolder, open);
	const dragLine = { showsDragLine: dnd.showsDragLine, isDragAnchor: dnd.isDragAnchor };

	const onSelect = useCallback(() => {
		if (isGroup || (isFolder && isSelected)) return toggleExpanded(id, !open);
		select(id);
	}, [id, isGroup, isFolder, isSelected, open, select, toggleExpanded]);

	if (!data) return null;

	const isNested = level > 1;

	const commonProps = {
		data,
		dnd,
		dragLine,
		insertionLine,
		isNested,
		isMultiSelected,
		isSelected,
		itemRef,
		level,
		onAddChild: isUnnestable ? undefined : () => createArticle(id, childIds.at(-1)),
		onSelect,
	};

	if (isFolder) {
		return (
			<EditFolderItem
				{...commonProps}
				onToggle={(next) => toggleExpanded(id, next)}
				open={open}
				virtualized={virtualized}
			>
				{!virtualized &&
					childIds.map((childId) => <NavigationTreeItem id={childId} key={childId} level={level + 1} />)}
			</EditFolderItem>
		);
	}

	return <EditArticleItem {...commonProps} />;
};

export const NavigationTreeItem = memo(NavigationTreeItemInner);
