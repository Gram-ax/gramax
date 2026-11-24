import { expect, type Locator, type Page } from "@playwright/test";

export const diffPanel = (page: Page) => page.getByRole("toolbar", { name: "Change navigation" });

export const changeCounter = (page: Page) => diffPanel(page).getByRole("status");

export const changeBars = (page: Page) => page.getByRole("img", { name: /^(Added|Modified)$/ });

export const deletedStripes = (page: Page) => page.getByRole("img", { name: "Deleted", exact: true });

export const deletedMarkers = (page: Page, options: { expanded?: boolean } = {}) =>
	page.getByRole("button", { name: "Deleted", exact: true, ...options });

// The collapsed marker has zero height, so Playwright treats it as hidden and pseudo-element sizes
// survive overflow clipping; only a hit test at the triangle proves the seam is drawn. A floating
// panel may lie over the article, so the hit test looks through the whole stack at that point.
export const seamIsDrawn = (page: Page) =>
	deletedMarkers(page).evaluateAll((markers) =>
		markers.some((marker) => {
			const rect = marker.getBoundingClientRect();
			if (rect.top < 0 || rect.top > window.innerHeight) marker.scrollIntoView({ block: "center" });
			const { left, top } = marker.getBoundingClientRect();
			const axis = Number.parseFloat(getComputedStyle(marker).getPropertyValue("--diff-column-axis"));
			if (!Number.isFinite(axis)) return false;
			return document.elementsFromPoint(left + axis, top - 5).includes(marker);
		}),
	);

export const columnAxis = (marker: Locator) =>
	marker.evaluate((node) => Number.parseFloat(getComputedStyle(node).getPropertyValue("--diff-column-axis")) || 0);

// A collapsed marker has no box to click, so it is activated from the keyboard.
export const toggleMarker = async (marker: Locator) => {
	await marker.focus();
	await marker.press("Enter");
};

export const expandDeletions = async (page: Page) => {
	const count = await deletedMarkers(page).count();
	const collapsed = deletedMarkers(page, { expanded: false });
	for (let left = await collapsed.count(); left > 0; left--) {
		await toggleMarker(collapsed.first());
		await expect(collapsed).toHaveCount(left - 1);
	}
	return count;
};
