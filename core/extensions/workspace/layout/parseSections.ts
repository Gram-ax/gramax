import {
	isCatalogItem,
	isSectionItem,
	type WidgetLayoutItem,
	type WorkspaceLayoutItem,
	WorkspaceView,
} from "@ext/workspace/WorkspaceConfig";
import {
	type HomeFolder,
	type HomeItem,
	type HomeSections,
	isHomeCatalog,
	isHomeFolder,
	isHomeWidget,
	UNCATEGORIZED_ID,
} from "./homeLayoutTypes";

const parseFolder = (folder: HomeFolder): WorkspaceLayoutItem => ({
	type: "section",
	id: folder.id,
	title: folder.title,
	view: WorkspaceView.folder,
	items: [...folder.items.map((name) => ({ type: "catalog" as const, name })), ...(folder.children ?? [])],
	...(folder.icon ? { icon: folder.icon } : {}),
	...(folder.description ? { description: folder.description } : {}),
});

/** The layout keeps a text block's place, size and title; its document is the file `widgets/<id>.md`. */
const storedWidget = (widget: WidgetLayoutItem): WidgetLayoutItem => {
	if (widget.widget !== "content") return widget;
	const {
		document: _document,
		resources: _resources,
		...props
	} = widget.props as typeof widget.props & {
		resources?: Record<string, string>;
	};
	return { ...widget, props };
};

const parseItems = (items: HomeItem[]): WorkspaceLayoutItem[] =>
	items.map((item): WorkspaceLayoutItem => {
		if (isHomeCatalog(item)) return { type: "catalog", name: item.name };
		if (isHomeWidget(item)) return item.shared ? { type: "shared-widget", id: item.id } : storedWidget(item);
		return isHomeFolder(item) ? parseFolder(item) : item;
	});

export const parseSections = (sections: HomeSections): WorkspaceLayoutItem[] => [
	...sections
		.filter((section) => section.id !== UNCATEGORIZED_ID)
		.map(
			(section): WorkspaceLayoutItem => ({
				type: "section",
				id: section.id,
				title: section.title ?? "",
				view: WorkspaceView.section,
				items: parseItems(section.items),
				...(section.icon ? { icon: section.icon } : {}),
				...(section.description ? { description: section.description } : {}),
			}),
		),
	...parseItems(sections.find((section) => section.id === UNCATEGORIZED_ID)?.items ?? []),
];

/** Every catalog the saving client had on screen, folders included — what it saw, not where it put it. */
const layoutCatalogs = (items: WorkspaceLayoutItem[]): string[] =>
	items.flatMap((item) => {
		if (isCatalogItem(item)) return [item.name];
		return isSectionItem(item) ? layoutCatalogs(item.items) : [];
	});

const seenInItem = (item: HomeItem): string[] => {
	if (isHomeCatalog(item)) return [item.name];
	return isHomeFolder(item) ? [...item.items, ...layoutCatalogs(item.children ?? [])] : [];
};

export const seenCatalogs = (sections: HomeSections): string[] =>
	sections.flatMap((section) => section.items.flatMap((item) => seenInItem(item)));
