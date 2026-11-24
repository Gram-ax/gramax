import getTocItems, { type LevelTocItem, type TocItem } from "@ext/navigation/article/logic/createTocItems";

export const TOC_HEADING_ATTRIBUTE = "data-toc-heading";
export const TOC_ITEMS_ATTRIBUTE = "data-toc-items";

const TOC_SELECTOR = [
	...["h1", "h2", "h3", "h4"].map((tag) => `${tag}[${TOC_HEADING_ATTRIBUTE}]`),
	`[${TOC_ITEMS_ATTRIBUTE}]`,
].join(", ");

const isInInactiveTab = (element: Element): boolean => {
	for (let tab = element.closest<HTMLElement>(".tab[data-tab-index]"); tab; ) {
		const root = tab.closest<HTMLElement>('[data-component="tabs"]');
		const activeTab = root?.dataset.activeTab;
		if (activeTab !== undefined && activeTab !== tab.dataset.tabIndex) return true;
		tab = (root ?? tab).parentElement?.closest<HTMLElement>(".tab[data-tab-index]") ?? null;
	}
	return false;
};

const toLevelItems = (element: Element): LevelTocItem[] => {
	const embedded = element.getAttribute(TOC_ITEMS_ATTRIBUTE);
	if (embedded !== null) {
		const items: TocItem[] = JSON.parse(embedded);
		return items.map((item) => ({ ...item, level: 0, isEmbedded: true }));
	}

	const level = Number(element.tagName.slice(1));
	return [
		{
			level: level === 1 ? 2 : level,
			url: `#${element.id}`,
			title: element.textContent.trim(),
			items: [],
		},
	];
};

const scanTocItems = (article: HTMLElement): TocItem[] => {
	const levelItems = Array.from(article.querySelectorAll(TOC_SELECTOR))
		.filter((element) => !isInInactiveTab(element))
		.flatMap(toLevelItems);

	return getTocItems(levelItems);
};

export default scanTocItems;
