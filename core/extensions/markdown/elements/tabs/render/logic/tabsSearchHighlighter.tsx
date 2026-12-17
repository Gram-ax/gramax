const revealTab = (foundEl: HTMLElement) => {
	const tabsEl = foundEl.closest('[data-component="tabs"]');
	if (!tabsEl) return;

	const isFoundElementTabActivator = foundEl.parentElement?.classList.contains("case");
	if (isFoundElementTabActivator) {
		foundEl.click();
		return;
	}

	const tabWithFoundElement = foundEl.closest(".tab");
	if (!tabWithFoundElement) return;

	const tabCaseAttr = tabWithFoundElement.getAttribute("data-tab-index");
	const tabCaseIndex =
		tabCaseAttr !== null
			? parseInt(tabCaseAttr, 10)
			: (() => {
					const tabCaseClassName = Array.from(tabWithFoundElement.classList.values()).find((className) =>
						className.startsWith("c-"),
					);
					return tabCaseClassName ? parseInt(tabCaseClassName.slice(2), 10) : Number.NaN;
				})();
	if (Number.isNaN(tabCaseIndex)) return;

	const neededTabActivator =
		tabsEl.querySelector<HTMLElement>(`:scope > .switch .case[data-tab-index="${tabCaseIndex}"]`) ??
		tabsEl.querySelector<HTMLElement>(`:scope > .switch .case:nth-of-type(${tabCaseIndex + 1})`) ??
		tabsEl.querySelector<HTMLElement>(`:scope > .case:nth-of-type(${tabCaseIndex + 1})`);
	if (!neededTabActivator) return;

	// div in editor / span in docportal; it is the toggle that switches the tab, a click on `.case` does not reach it
	const elementToHighlight = neededTabActivator.querySelector<HTMLElement>(":scope > *");
	if (!neededTabActivator.classList.contains("active")) (elementToHighlight ?? neededTabActivator).click();

	return elementToHighlight ? { additionalElementsToHighlight: [elementToHighlight] } : undefined;
};

export const tabsSearchHighlighter = (foundEl: HTMLElement) => {
	const additionalElementsToHighlight: HTMLElement[] = [];
	let target = foundEl;
	while (target) {
		const tabs = target.closest<HTMLElement>('[data-component="tabs"]');
		if (!tabs) break;
		const result = revealTab(target);
		if (result) additionalElementsToHighlight.push(...result.additionalElementsToHighlight);
		target = tabs.parentElement;
	}
	return additionalElementsToHighlight.length ? { additionalElementsToHighlight } : undefined;
};
