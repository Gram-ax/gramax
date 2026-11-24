import { expect, type Locator, type Page } from "@playwright/test";
import { APP_READY } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";

/** One attempt inside a `toPass` loop: a property of the loop, not of the operation. */
const ONE_ATTEMPT = 2_000;

/**
 * Switches the interface language with the home page's language menu. The app reloads itself; the
 * account button naming itself in the new language is what says it is back.
 */
export const switchUiLanguage = async (page: Page, language: "English" | "Русский"): Promise<void> => {
	await gotoWhenReady(page, "/");
	// The home page shows its menu bar before the app is done starting, and a click that lands meanwhile is lost or
	// runs out of its time: the menu is opened until it shows the language.
	const item = page.getByRole("menuitem", { name: language });
	await expect(async () => {
		if (!(await item.isVisible())) await page.getByTestId("switch-ui-language").click({ timeout: ONE_ATTEMPT });
		await expect(item).toBeVisible({ timeout: ONE_ATTEMPT });
	}).toPass({ timeout: APP_READY });
	await item.click();
	await expect(page.getByRole("button", { name: language === "English" ? "Account" : "Аккаунт" })).toBeVisible({
		timeout: APP_READY,
	});
};

/**
 * Drags a navigation row into another one. The tree's drop mode flips between "before", "into" and
 * "after" within a few pixels of a row, so the pointer walks down the target one pixel at a time and
 * lets go only once the target reports itself as the drop target — the row sets `data-drop-target`
 * from the same flag that lights it up.
 */
export const dragInto = async (page: Page, source: Locator, target: Locator): Promise<void> => {
	const sBox = (await source.boundingBox())!;
	const sx = sBox.x + sBox.width / 2;
	const sy = sBox.y + sBox.height / 2;

	await page.mouse.move(sx, sy);
	await page.mouse.down();
	await page.mouse.move(sx, sy + 12, { steps: 4 });

	const tBox = (await target.boundingBox())!;
	const tx = tBox.x + 50;
	for (let y = tBox.y - 4; y <= tBox.y + tBox.height + 4; y += 1) {
		await page.mouse.move(tx, y, { steps: 1 });
		// A real pointer moves once a frame; the tree reads the row under it one move late.
		await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
		if ((await target.getAttribute("data-drop-target")) === "true") break;
	}
	await expect(target, "the target row becomes the 'into' drop target").toHaveAttribute("data-drop-target", "true");

	await page.mouse.up();
};
