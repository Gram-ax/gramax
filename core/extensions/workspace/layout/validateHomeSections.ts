import {
	isSectionItem,
	isWidgetItem,
	type WidgetLayoutItem,
	type WorkspaceLayout,
	type WorkspaceLayoutItem,
} from "@ext/workspace/WorkspaceConfig";
import type { HomeSections } from "./homeLayoutTypes";
import { validateWidget } from "./validateWidget";
import { MAX_WIDGETS, MAX_WIDGETS_SIZE } from "./validation";

const record = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const folderChildren = (items: unknown, depth = 0): boolean =>
	Array.isArray(items) &&
	depth < 32 &&
	items.every(
		(item) =>
			record(item) &&
			((item.type === "catalog" && typeof item.name === "string") ||
				(item.type === "section" && typeof item.id === "string" && folderChildren(item.items, depth + 1))),
	);

const isHomeSections = (value: unknown): value is HomeSections =>
	Array.isArray(value) &&
	value.every(
		(section) =>
			record(section) &&
			typeof section.id === "string" &&
			Array.isArray(section.items) &&
			section.items.every((item) => {
				if (!record(item)) return false;
				if (item.type === "catalog") return typeof item.name === "string";
				if (typeof item.id !== "string") return false;
				if (item.type === "folder")
					return (
						Array.isArray(item.items) &&
						item.items.every((name) => typeof name === "string") &&
						(item.children === undefined || folderChildren(item.children))
					);
				return item.type === "widget"
					? typeof item.widget === "string" &&
							typeof item.w === "number" &&
							typeof item.h === "number" &&
							record(item.props)
					: typeof item.type === "string";
			}),
	);

/** Widgets by id, as they were before the edit: a widget equal to its predecessor is not validated again. */
export type PreviousWidgets = ReadonlyMap<string, WidgetLayoutItem>;

const withoutMark = ({ shared: _shared, ...widget }: WidgetLayoutItem) => JSON.stringify(widget);

export const sectionWidgets = (sections: HomeSections): PreviousWidgets =>
	new Map(
		sections.flatMap((section) =>
			section.items.flatMap((item): [string, WidgetLayoutItem][] =>
				item.type === "widget" ? [[item.id, item]] : [],
			),
		),
	);

export const layoutWidgets = (items: WorkspaceLayoutItem[]): PreviousWidgets => {
	const widgets = new Map<string, WidgetLayoutItem>();
	const collect = (list: WorkspaceLayoutItem[]) => {
		for (const item of list) {
			if (isSectionItem(item)) collect(item.items);
			else if (isWidgetItem(item)) widgets.set(item.id, item);
		}
	};
	collect(items);
	return widgets;
};

export const allLayoutWidgets = (layout?: WorkspaceLayout): PreviousWidgets =>
	layoutWidgets([...(layout?.items ?? []), ...(layout?.personal?.items ?? [])]);

const needsCheck = (widget: WidgetLayoutItem, previous: PreviousWidgets) => {
	if (widget.shared) return false;
	const before = previous.get(widget.id);
	return !before || withoutMark(before) !== withoutMark(widget);
};

/** The first broken widget in on-screen order; a shared or unchanged widget is not the saving user's to fix. */
export const validateHomeSections = (
	sections: unknown,
	previous: PreviousWidgets = new Map(),
): { widgetId: string; sectionId: string } | null => {
	if (!isHomeSections(sections)) return { widgetId: "", sectionId: "" };
	let count = 0;
	let size = 0;
	for (const section of sections) {
		for (const item of section.items) {
			const broken = { widgetId: "id" in item ? item.id : item.type, sectionId: section.id };
			if (!["catalog", "folder", "widget"].includes(item.type)) return broken;
			if (item.type !== "widget" || item.shared) continue;
			count++;
			size += JSON.stringify(item.props ?? {}).length;
			if (count > MAX_WIDGETS || size > MAX_WIDGETS_SIZE) return broken;
			if (needsCheck(item, previous) && validateWidget(item)) return { widgetId: item.id, sectionId: section.id };
		}
	}
	return null;
};
