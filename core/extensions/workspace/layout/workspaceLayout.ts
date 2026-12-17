import {
	isCatalogItem,
	isSectionItem,
	type WorkspaceConfig,
	type WorkspaceLayout,
	type WorkspaceLayoutItem,
	type WorkspaceSection,
	WorkspaceView,
} from "@ext/workspace/WorkspaceConfig";
import type { HomeItem } from "./homeLayoutTypes";

const legacySectionItem = (id: string, section: WorkspaceSection): WorkspaceLayoutItem => ({
	type: "section",
	id,
	title: section.title,
	...(section.view ? { view: section.view } : {}),
	...(section.icon ? { icon: section.icon } : {}),
	...(section.description ? { description: section.description } : {}),
	items: [
		...legacySectionItems(section.sections),
		...(section.catalogs ?? []).map((name) => ({ type: "catalog" as const, name })),
	],
});

const legacySectionItems = (sections?: Record<string, WorkspaceSection>): WorkspaceLayoutItem[] => {
	const entries = Object.entries(sections ?? {});
	return [
		...entries.filter(([, section]) => section.view === WorkspaceView.section),
		...entries.filter(([, section]) => section.view !== WorkspaceView.section),
	].map(([id, section]) => legacySectionItem(id, section));
};

export const resolveWorkspaceLayout = (config: WorkspaceConfig): WorkspaceLayout => {
	if (config.layout) return config.layout;
	const items = legacySectionItems(config.sections ?? config.groups);
	return {
		items,
		...(config.personalSections ? { personal: { items: legacySectionItems(config.personalSections) } } : {}),
	};
};

/** A home folder is a nested section in the layout, so both share the `section:` namespace. */
export const layoutItemId = (item: WorkspaceLayoutItem | HomeItem): string => {
	if (item.type === "catalog") return `catalog:${item.name}`;
	return `${item.type === "folder" ? "section" : item.type}:${item.id}`;
};

export const withWorkspaceLayoutItems = (
	config: WorkspaceConfig,
	items: WorkspaceLayoutItem[],
	scope: "global" | "personal",
): WorkspaceConfig => {
	const layout = resolveWorkspaceLayout(config);
	return withWorkspaceLayout(config, scope === "global" ? { ...layout, items } : { ...layout, personal: { items } });
};

const withWorkspaceLayout = (config: WorkspaceConfig, layout: WorkspaceLayout): WorkspaceConfig => {
	const next = { ...config, layout };
	delete next.groups;
	delete next.sections;
	delete next.personalSections;
	return next;
};

/** Keeps the old catalog's first placement and removes stale references to its new name within the same view. */
export const renameCatalogInLayoutItems = (
	items: WorkspaceLayoutItem[],
	prevName: string,
	nextName: string,
): WorkspaceLayoutItem[] => {
	if (prevName === nextName) return items;
	let renamed = false;
	const visit = (children: WorkspaceLayoutItem[]): WorkspaceLayoutItem[] => {
		const next = children.flatMap((item): WorkspaceLayoutItem[] => {
			if (isSectionItem(item)) {
				const nested = visit(item.items);
				return [nested === item.items ? item : { ...item, items: nested }];
			}
			if (!isCatalogItem(item)) return [item];
			if (item.name === nextName) return [];
			if (item.name !== prevName) return [item];
			if (renamed) return [];
			renamed = true;
			return [{ ...item, name: nextName }];
		});
		return next.length === children.length && next.every((item, index) => item === children[index])
			? children
			: next;
	};
	const next = visit(items);
	return renamed ? next : items;
};

export const renameCatalogInWorkspaceLayout = (
	config: WorkspaceConfig,
	prevName: string,
	nextName: string,
): WorkspaceConfig => {
	const layout = resolveWorkspaceLayout(config);
	const items = renameCatalogInLayoutItems(layout.items, prevName, nextName);
	const previousPersonalItems = layout.personal?.items;
	const personalItems =
		previousPersonalItems && renameCatalogInLayoutItems(previousPersonalItems, prevName, nextName);
	if (items === layout.items && personalItems === previousPersonalItems) return config;
	return withWorkspaceLayout(config, {
		...layout,
		items,
		...(personalItems !== previousPersonalItems ? { personal: { items: personalItems } } : {}),
	});
};
