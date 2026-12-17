import { expect, type Page } from "@playwright/test";

const isDark = (page: Page) => page.evaluate(() => document.documentElement.classList.contains("dark"));

/**
 * Switches the theme with the toolbar button, the way a reader does.
 *
 * Not by seeding `app-settings-cache` and reloading: the button also saves the theme to the app settings,
 * and at boot the web app lets those win over the cache — so once any earlier test in the worker pressed it,
 * a seeded theme is overwritten as the page loads.
 */
export const setDarkTheme = async (page: Page, dark: boolean) => {
	if ((await isDark(page)) !== dark) await page.getByRole("button", { name: "Change theme" }).click();
	await expect.poll(() => isDark(page)).toBe(dark);
};
