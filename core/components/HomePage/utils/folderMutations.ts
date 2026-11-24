import { uniqueName } from "@core/utils/uniqueName";
import { transliterate } from "@core-ui/languageConverter/transliterate";
import { catalogItem } from "./homeLayoutBuilders";
import {
	type HomeFolder,
	type HomeSection,
	type HomeSections,
	isHomeFolder,
	NEW_FOLDER_KEY,
	NEW_SECTION_KEY,
} from "./homeLayoutTypes";
import {
	allLayoutIds,
	findContainer,
	findFolder,
	insertBeforeUncategorized,
	isSameOrder,
	itemMatches,
	updateSectionItems,
} from "./sectionHelpers";

/** Turns a folder back into a section of its own, placed above the uncategorized one. */
export const convertFolderToSection = (sections: HomeSections, folderId: string): HomeSections => {
	const containerId = findContainer(sections, "folder", folderId);
	if (!containerId) return sections;
	const container = sections.find((section) => section.id === containerId);
	const folder = container?.items.find((item): item is HomeFolder => isHomeFolder(item) && item.id === folderId);
	if (!folder) return sections;
	const slug = transliterate(folder.title, { kebab: true }) || NEW_SECTION_KEY;
	const newSection: HomeSection = {
		id: uniqueName(
			slug,
			allLayoutIds(sections).filter((id) => id !== folderId),
		),
		title: folder.title,
		items: folder.items.map(catalogItem),
	};
	return insertBeforeUncategorized(
		updateSectionItems(sections, containerId, (items) =>
			items.filter((item) => !itemMatches(item, "folder", folderId)),
		),
		newSection,
	);
};

/** Unpacks the folder where it stands, so its catalogs keep the place the folder occupied. */
export const deleteFolder = (sections: HomeSections, folderId: string): HomeSections => {
	const containerId = findContainer(sections, "folder", folderId);
	if (!containerId) return sections;
	return updateSectionItems(sections, containerId, (items) => {
		const index = items.findIndex((item) => itemMatches(item, "folder", folderId));
		const folder = items[index];
		if (!folder || !isHomeFolder(folder)) return items;
		return [...items.slice(0, index), ...folder.items.map(catalogItem), ...items.slice(index + 1)];
	});
};

export const renameFolder = (sections: HomeSections, folderId: string, title: string): HomeSections => {
	const containerId = findContainer(sections, "folder", folderId);
	if (!containerId) return sections;
	return updateSectionItems(sections, containerId, (items) => {
		const folder = findFolder(items, folderId);
		if (!folder || folder.title === title) return items;
		const newId = uniqueName(
			transliterate(title, { kebab: true }) || NEW_FOLDER_KEY,
			allLayoutIds(sections).filter((id) => id !== folderId),
		);
		return items.map((item) => (isHomeFolder(item) && item.id === folderId ? { ...item, id: newId, title } : item));
	});
};

/**
 * Moves a catalog out of the folder and keeps it in the folder's section, right after the folder — or in the folder's
 * place once the folder holds nothing and is dropped.
 */
export const removeFromFolder = (
	sections: HomeSections,
	sectionId: string,
	folderId: string,
	catalogName: string,
): HomeSections =>
	updateSectionItems(sections, sectionId, (items) => {
		const index = items.findIndex((item) => itemMatches(item, "folder", folderId));
		const folder = items[index];
		if (!folder || !isHomeFolder(folder) || !folder.items.includes(catalogName)) return items;
		const rest = folder.items.filter((name) => name !== catalogName);
		const keptFolder = rest.length ? [{ ...folder, items: rest }] : [];
		return [...items.slice(0, index), ...keptFolder, catalogItem(catalogName), ...items.slice(index + 1)];
	});

export const reorderFolderItems = (
	sections: HomeSections,
	sectionId: string,
	folderId: string,
	newOrder: string[],
): HomeSections => {
	return updateSectionItems(sections, sectionId, (items) => {
		const folder = findFolder(items, folderId);
		if (!folder || isSameOrder(folder.items, newOrder)) return items;
		return items.map((item) => (isHomeFolder(item) && item.id === folderId ? { ...item, items: newOrder } : item));
	});
};
