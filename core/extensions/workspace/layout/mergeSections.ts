import {
	isCatalogItem,
	isSectionItem,
	isSharedWidgetItem,
	isWidgetItem,
	type WorkspaceConfig,
	type WorkspaceLayoutItem,
} from "@ext/workspace/WorkspaceConfig";
import type { HomeLayoutEditScope, HomeSections } from "./homeLayoutTypes";
import { parseSections, seenCatalogs } from "./parseSections";
import { layoutItemId, resolveWorkspaceLayout } from "./workspaceLayout";

/** A widget this client draws, so its absence means the user removed it; anything else was never on screen. */
const isDrawnWidget = (item: WorkspaceLayoutItem, hiddenSharedIds: ReadonlySet<string>) =>
	isWidgetItem(item) || (isSharedWidgetItem(item) && !hiddenSharedIds.has(item.id));

const retainHidden = (
	item: WorkspaceLayoutItem,
	visibleCatalogs: Set<string>,
	hiddenSharedIds: ReadonlySet<string>,
): WorkspaceLayoutItem | null => {
	if (isCatalogItem(item)) return visibleCatalogs.has(item.name) ? null : item;
	if (!isSectionItem(item)) return isDrawnWidget(item, hiddenSharedIds) ? null : item;
	const items = item.items
		.map((child) => retainHidden(child, visibleCatalogs, hiddenSharedIds))
		.filter((child): child is WorkspaceLayoutItem => child !== null);
	return items.length ? { ...item, items } : null;
};

/** Keeps items unavailable to the saving user at their previous sibling positions. */
export const mergeLayoutItems = (
	previous: WorkspaceLayoutItem[],
	next: WorkspaceLayoutItem[],
	seen: string[],
	hiddenSharedIds: ReadonlySet<string> = new Set(),
): WorkspaceLayoutItem[] => {
	const visibleCatalogs = new Set(seen);
	const previousById = new Map(previous.map((item) => [layoutItemId(item), item]));
	const result = next.map((item) => {
		if (!isSectionItem(item)) return item;
		const old = previousById.get(layoutItemId(item));
		return old && isSectionItem(old)
			? { ...item, items: mergeLayoutItems(old.items, item.items, seen, hiddenSharedIds) }
			: item;
	});

	let anchor = -1;
	for (const old of previous) {
		const id = layoutItemId(old);
		const at = result.findIndex((item) => layoutItemId(item) === id);
		if (at !== -1) {
			anchor = at;
			continue;
		}
		const hidden = retainHidden(old, visibleCatalogs, hiddenSharedIds);
		if (hidden) result.splice(++anchor, 0, hidden);
	}

	return result;
};

/** References to future shared widget kinds are hidden from this client, not removed by the user. */
const hiddenSharedWidgetIds = (items: WorkspaceLayoutItem[]): string[] =>
	items.flatMap((item) => {
		if (isSectionItem(item)) return hiddenSharedWidgetIds(item.items);
		if (item.type !== "widget") return [];
		const id = item.id;
		return isWidgetItem(item) ? [] : [id];
	});

export const mergeWorkspaceLayoutItems = (
	config: WorkspaceConfig,
	sections: HomeSections,
	scope: HomeLayoutEditScope,
): WorkspaceLayoutItem[] => {
	const layout = resolveWorkspaceLayout(config);
	const previous = scope === "global" ? layout.items : (layout.personal?.items ?? layout.items);
	const hiddenSharedIds = new Set(scope === "personal" ? hiddenSharedWidgetIds(layout.items) : []);
	return mergeLayoutItems(previous, parseSections(sections), seenCatalogs(sections), hiddenSharedIds);
};
