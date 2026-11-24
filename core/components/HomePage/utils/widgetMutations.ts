import { arrayMove } from "@dnd-kit/sortable";
import type { WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { findFreeCells } from "./freeCells";
import { effectiveSize, gridPlacements } from "./gridSize";
import type { HomeItem, HomeSections } from "./homeLayoutTypes";
import { upsertUncategorizedItems } from "./sectionHelpers";
import type { HomeItemSize } from "./widgetSizes";

export type WidgetKind = WidgetLayoutItem["widget"];
export type WidgetPropsUpdate = {
	[K in WidgetKind]: { widget: K; props: Partial<Extract<WidgetLayoutItem, { widget: K }>["props"]> };
}[WidgetKind];

export const createWidget = (kind: WidgetKind): WidgetLayoutItem => {
	const base = { type: "widget" as const, id: crypto.randomUUID() };
	switch (kind) {
		case "content":
			return {
				...base,
				widget: "content",
				w: 2,
				h: 4,
				props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
			};
		case "html":
			return { ...base, widget: "html", w: 2, h: 2, props: { html: "" } };
	}
};

export const addWidget = (sections: HomeSections, widget: WidgetLayoutItem): HomeSections =>
	upsertUncategorizedItems(sections, [widget]);

const mapWidgets = (
	sections: HomeSections,
	update: (widget: WidgetLayoutItem) => WidgetLayoutItem | null,
): HomeSections =>
	sections.map((section) => ({
		...section,
		items: section.items.flatMap((item): HomeItem[] => {
			if (item.type !== "widget") return [item];
			const next = update(item);
			return next ? [next] : [];
		}),
	}));

export const updateWidgetProps = (sections: HomeSections, id: string, update: WidgetPropsUpdate): HomeSections =>
	mapWidgets(sections, (widget) => {
		if (widget.id !== id || widget.widget !== update.widget) return widget;
		switch (update.widget) {
			case "content":
				return widget.widget === "content"
					? { ...widget, props: { ...widget.props, ...update.props } }
					: widget;
			case "html":
				return widget.widget === "html" ? { ...widget, props: { ...widget.props, ...update.props } } : widget;
		}
	});

export const removeWidget = (sections: HomeSections, id: string): HomeSections =>
	mapWidgets(sections, (widget) => (widget.id === id ? null : widget));

export const holeArea = (items: HomeItem[], cols: number) =>
	findFreeCells(
		items.map((item) => effectiveSize(item, cols)),
		cols,
	).reduce((sum, cell) => sum + cell.w * cell.h, 0);

const withSize = (item: HomeItem, [w, h]: HomeItemSize): HomeItem => ({ ...item, w, h }) as HomeItem;

const itemToStandBefore = (drawn: HomeItem[], widget: HomeItem, size: HomeItemSize, cols: number): HomeItem | null => {
	const index = drawn.indexOf(widget);
	const resized = drawn.map((item) => (item === widget ? withSize(item, size) : item));
	const rows = gridPlacements(drawn, cols).map((placement) => placement.row);
	for (let target = index; target >= 0 && rows[target] === rows[index]; target--) {
		const moved = arrayMove(resized, index, target);
		if (gridPlacements(moved, cols)[target].row === rows[index]) return target === index ? null : drawn[target];
	}
	return null;
};

export const resizeWidget = (
	sections: HomeSections,
	id: string,
	size: HomeItemSize,
	cols: number,
	isDrawn: (item: HomeItem) => boolean,
): HomeSections =>
	sections.map((section) => {
		const at = section.items.findIndex((item) => item.type === "widget" && item.id === id);
		if (at === -1) return section;
		const widget = section.items[at];
		const items = section.items.map((item) => (item === widget ? withSize(item, size) : item));
		const before = itemToStandBefore(section.items.filter(isDrawn), widget, size, cols);
		if (!before) return { ...section, items };
		const rest = items.filter((_, index) => index !== at);
		const target = rest.indexOf(before);
		return { ...section, items: [...rest.slice(0, target), items[at], ...rest.slice(target)] };
	});

export const findWidget = (sections: HomeSections, id: string): WidgetLayoutItem | null => {
	for (const section of sections) {
		const found = section.items.find((item) => item.type === "widget" && item.id === id);
		if (found?.type === "widget") return found;
	}
	return null;
};
