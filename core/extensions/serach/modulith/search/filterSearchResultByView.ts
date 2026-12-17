import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import { isTabVisible } from "@ext/markdown/elements/tabs/render/logic/getVisibleTabs";
import type { SearchResult, SearchResultItem } from "@ext/serach/modulith/search/ModulithSearchClient";
import type { SearchResultMarkItem } from "@ext/serach/Searcher";

const hasHighlight = (marks: SearchResultMarkItem[]) => marks?.some((mark) => mark.type === "highlight");

export function filterSearchResultByView(
	result: SearchResult,
	view: CatalogView | undefined,
): SearchResult | undefined {
	if (!view?.filters?.length) return result;
	let removed = false;

	const filterItems = (items: SearchResultItem[]): SearchResultItem[] =>
		items.flatMap<SearchResultItem>((item) => {
			if (item.type === "paragraph") return [item];
			if (
				item.type === "block" &&
				item.metadata?.type === "tab" &&
				!isTabVisible(item.metadata.properties, view)
			) {
				removed = true;
				return [];
			}
			const children = filterItems(item.items);
			return children.length ||
				hasHighlight(item.title) ||
				(item.type === "block" && hasHighlight(item.embeddedLinkTitle))
				? [{ ...item, items: children }]
				: [];
		});

	const items = filterItems(result.items);
	if (!removed) return result;
	return items.length || hasHighlight(result.title) ? { ...result, items } : undefined;
}
