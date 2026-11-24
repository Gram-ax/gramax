import type { Page } from "@playwright/test";

/**
 * Takes focus off whatever holds it before a shot. A focused editor draws its caret into the picture, and
 * `caret: "hide"` does not keep it out of every frame.
 */
export const dropFocus = (page: Page): Promise<void> =>
	page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

/**
 * Runs `shoot` in a window `height` pixels tall. An element taller than the scroll container it sits in is
 * painted only where the container shows it, so a shot of it comes out blank below that.
 */
export const inTallWindow = async (page: Page, height: number, shoot: () => Promise<void>): Promise<void> => {
	const size = page.viewportSize();
	if (!size) throw new Error("the page has no viewport to resize");
	await page.setViewportSize({ width: size.width, height });
	try {
		await shoot();
	} finally {
		await page.setViewportSize(size);
	}
};
