import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import CatalogViewRules from "@ext/catalog/views/logic/rules/CatalogViewRules";
import type { ViewSettings } from "@ext/markdown/elements/view/models/ViewSettings";
import getCatalogPropertyMap from "@ext/properties/logic/grouping/getCatalogPropertyMap";
import ViewFilter, { type OrderValue } from "@ext/properties/logic/ViewFilter";
import ViewLocalizationFilter from "@ext/properties/logic/viewLocalizationFilter";
import { type Property, PropertyTypes, type PropertyValue, type ViewRenderGroup } from "@ext/properties/models";
import { Display } from "@ext/properties/models/display";
import RuleProvider from "@ext/rules/RuleProvider";
import type { JSONContent } from "@tiptap/core";

const normalizeOrderby = (raw: unknown): OrderValue[] => {
	if (!Array.isArray(raw)) return [];
	return raw.flatMap((entry) => {
		if (!entry || typeof entry !== "object") return [];
		const record = entry as { id?: string; name?: string; value?: string[] };
		const id = record.id ?? record.name;
		if (!id) return [];
		return [{ id, value: Array.isArray(record.value) ? record.value : [] }];
	});
};

export interface ExtractedViewSettings extends Omit<ViewSettings, "orderby"> {
	orderby: OrderValue[];
}

const toViewSettings = (raw: unknown): ExtractedViewSettings => {
	const attrs = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	return {
		defs: Array.isArray(attrs.defs) ? (attrs.defs as PropertyValue[]) : [],
		orderby: normalizeOrderby(attrs.orderby),
		groupby: Array.isArray(attrs.groupby) ? (attrs.groupby as string[]) : [],
		select: Array.isArray(attrs.select) ? (attrs.select as string[]) : [],
		display: (attrs.display as Display) || Display.List,
	};
};

export const extractViewSettings = (tree: JSONContent | null | undefined): ExtractedViewSettings[] => {
	const views: ExtractedViewSettings[] = [];
	const visited = new WeakSet<object>();

	const walk = (node: unknown) => {
		if (!node || typeof node !== "object") return;
		if (visited.has(node)) return;
		visited.add(node);

		if (Array.isArray(node)) {
			for (const item of node) walk(item);
			return;
		}

		const record = node as Record<string, unknown>;
		const type = record.type;

		if (type === "view") {
			views.push(toViewSettings(record.attrs));
		}

		if (record.content) walk(record.content);

		if (type === "fragment") {
			const attrs = record.attrs as Record<string, unknown> | undefined;
			if (attrs?.content) walk(attrs.content);
		}
	};

	walk(tree);
	return views;
};

const hasGanttDateProperties = (select: string[], catalogProperties: Map<string, Property>): boolean => {
	const [start, end] = select;
	return (
		!!start &&
		!!end &&
		catalogProperties.get(start)?.type === PropertyTypes.date &&
		catalogProperties.get(end)?.type === PropertyTypes.date
	);
};

const collectGroupItemPaths = (groups: ViewRenderGroup[], out: string[]) => {
	for (const group of groups) {
		for (const item of group.articles) out.push(item.itemPath);
		if (group.subgroups?.length) collectGroupItemPaths(group.subgroups, out);
	}
};

export const getViewLinks = async (article: Article, catalog: ContextualCatalog, ctx: Context): Promise<Path[]> => {
	const tree = await article.parsedContent.read((content) => content?.tree);
	const views = extractViewSettings(tree);
	if (!views.length) return [];

	const itemFilters = [
		...new RuleProvider(ctx, undefined, undefined).getItemFilters(),
		new CatalogViewRules(catalog).getItemFilter(),
		new ViewLocalizationFilter().getItemFilter(),
	];
	const allArticles = (await catalog.deref.getItems(itemFilters)) as Article[];
	const catalogProperties = getCatalogPropertyMap(catalog);

	const selfPath = article.ref.path.value;
	const seen = new Set<string>();
	const paths: Path[] = [];

	for (const view of views) {
		const validGroupby = view.groupby.filter((id) => catalogProperties.has(id));
		if (view.display === Display.Kanban && !validGroupby.length) continue;
		const validSelect = view.select.filter((id) => catalogProperties.has(id));
		if (view.display === Display.Gantt && !hasGanttDateProperties(validSelect, catalogProperties)) continue;

		const groups = await new ViewFilter(
			view.defs,
			view.orderby,
			validGroupby,
			[],
			allArticles,
			article,
			catalog,
			view.display,
			itemFilters,
			null,
			null,
			ctx,
		).getFilteredArticles();

		if (view.display === Display.Kanban && !groups[0]?.subgroups?.length) continue;

		const itemPaths: string[] = [];
		collectGroupItemPaths(groups, itemPaths);

		for (const itemPath of itemPaths) {
			if (itemPath === selfPath || seen.has(itemPath)) continue;
			seen.add(itemPath);
			paths.push(new Path(itemPath));
		}
	}

	return paths;
};
