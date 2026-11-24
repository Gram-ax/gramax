import { useArticleTabsStore } from "@ext/markdown/elements/tabs/logic/ArticleTabsStore";

const revealTabsOf = (element: HTMLElement): boolean => {
	const { setActive } = useArticleTabsStore.getState();
	let switched = false;

	for (let tab = element.closest<HTMLElement>(".tab[data-tab-index]"); tab; ) {
		const root = tab.closest<HTMLElement>('[data-component="tabs"][data-tabs-key]');
		if (root && root.dataset.activeTab !== tab.dataset.tabIndex) {
			setActive(root.dataset.tabsKey, Number(tab.dataset.tabIndex));
			switched = true;
		}
		tab = (root ?? tab).parentElement?.closest<HTMLElement>(".tab[data-tab-index]") ?? null;
	}

	return switched;
};

export default revealTabsOf;
