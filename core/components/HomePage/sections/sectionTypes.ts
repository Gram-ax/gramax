import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import type { ComponentType, ReactNode } from "react";

export interface GeneratedGroup {
	id: string;
	title: string;
	catalogLinks: CatalogLink[];
}

/**
 * What a section lets you do with itself while the layout is being edited. Either a section is editable and has all
 * of them, or it is not editable at all and has none — the uncategorized one, and every section outside edit mode.
 * Folder actions are not here: those work in the uncategorized section too, so they live in `HomeGroupContext`.
 */
export interface SectionEditActions {
	onTitleChange: (title: string) => void;
	onConvertToFolder: () => void;
	convertToFolderDisabled: boolean;
	convertToFolderNeedsConfirm: boolean;
	onDelete: () => void;
}

export interface SortableGroupProps {
	id: string;
	disabled: boolean;
	scrollKey: string;
	children: ReactNode;
}

export type SortableGroupComponent = ComponentType<SortableGroupProps>;
