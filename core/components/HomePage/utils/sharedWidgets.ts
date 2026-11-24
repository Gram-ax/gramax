import {
	isSectionItem,
	isSharedWidgetItem,
	isWidgetItem,
	type SectionLayoutItem,
	type WidgetLayoutItem,
	type WorkspaceLayoutItem,
	WorkspaceView,
} from "@ext/workspace/WorkspaceConfig";
import type { HomeSections } from "./homeLayoutTypes";
import { layoutItemId } from "./workspaceLayout";

const asShared = (widget: WidgetLayoutItem): WidgetLayoutItem => ({ ...widget, shared: true });

const markShared = (items: WorkspaceLayoutItem[]): WorkspaceLayoutItem[] =>
	items.map((item) => {
		if (isSectionItem(item)) return { ...item, items: markShared(item.items) };
		return isWidgetItem(item) ? asShared(item) : item;
	});

const sharedWidgetsById = (items: WorkspaceLayoutItem[]): Map<string, WidgetLayoutItem> => {
	const widgets = new Map<string, WidgetLayoutItem>();
	for (const item of items) {
		if (isSectionItem(item)) for (const [id, widget] of sharedWidgetsById(item.items)) widgets.set(id, widget);
		else if (isWidgetItem(item)) widgets.set(item.id, item);
	}
	return widgets;
};

const resolveReferences = (
	items: WorkspaceLayoutItem[],
	shared: Map<string, WidgetLayoutItem>,
): WorkspaceLayoutItem[] =>
	items.flatMap((item): WorkspaceLayoutItem[] => {
		if (isSharedWidgetItem(item)) {
			const widget = shared.get(item.id);
			return widget ? [asShared(widget)] : [];
		}
		return isSectionItem(item) ? [{ ...item, items: resolveReferences(item.items, shared) }] : [item];
	});

const placedWidgetIds = (items: WorkspaceLayoutItem[]): Set<string> => {
	const ids = new Set<string>();
	for (const item of items) {
		if (isSectionItem(item)) for (const id of placedWidgetIds(item.items)) ids.add(id);
		else if (isWidgetItem(item)) ids.add(item.id);
	}
	return ids;
};

const insertAfter = (list: WorkspaceLayoutItem[], widget: WorkspaceLayoutItem, previousId: string | null) => {
	const at = previousId === null ? -1 : list.findIndex((item) => layoutItemId(item) === previousId);
	list.splice(at === -1 ? list.length : at + 1, 0, widget);
};

type Placement = { widget: WidgetLayoutItem; sectionId: string | null; previousId: string | null };

const placementsOf = (items: WorkspaceLayoutItem[], sectionId: string | null): Placement[] =>
	items.flatMap((item, index) => {
		if (isSectionItem(item)) return placementsOf(item.items, item.id);
		if (!isWidgetItem(item)) return [];
		const previous = items[index - 1];
		return [{ widget: item, sectionId, previousId: previous ? layoutItemId(previous) : null }];
	});

const isViewSection = (item: WorkspaceLayoutItem, id: string): item is SectionLayoutItem =>
	isSectionItem(item) && item.id === id && item.view === WorkspaceView.section;

/**
 * Puts the shared-view widgets the personal view does not mention where the shared view has them:
 * in their own section when the personal view still has it, otherwise among the uncategorized.
 */
const placeNewSharedWidgets = (personal: WorkspaceLayoutItem[], global: WorkspaceLayoutItem[]) => {
	const placed = placedWidgetIds(personal);
	for (const { widget, sectionId, previousId } of placementsOf(global, null)) {
		if (placed.has(widget.id)) continue;
		const section = sectionId === null ? undefined : personal.find((item) => isViewSection(item, sectionId));
		if (section) insertAfter(section.items, asShared(widget), previousId);
		else insertAfter(personal, asShared(widget), sectionId === null ? previousId : null);
	}
};

/**
 * What the personal view shows: its own items with every shared-view widget in place. A reference becomes
 * the widget of the shared view; a widget no reference mentions stands where the shared view has it.
 */
export const resolvePersonalLayout = (
	global: WorkspaceLayoutItem[],
	personal: WorkspaceLayoutItem[] | undefined,
): WorkspaceLayoutItem[] => {
	if (personal === undefined) return markShared(global);
	const resolved = resolveReferences(personal, sharedWidgetsById(global));
	placeNewSharedWidgets(resolved, global);
	return resolved;
};

/** The shared view copied into the personal one keeps its widgets shared, so a save writes references to them. */
export const markSharedWidgets = (sections: HomeSections): HomeSections =>
	sections.map((section) => ({
		...section,
		items: section.items.map((item) => (item.type === "widget" ? asShared(item) : item)),
	}));
