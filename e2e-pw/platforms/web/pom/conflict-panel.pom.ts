import { expect, type Locator, type Page } from "@playwright/test";
import { GIT_UI } from "@utils/budgets";

export type ConflictVersion = "mine" | "incoming" | "both";

/** Named, because the publish panel the conflict state opens is a dialog too. */
export const conflictPanel = (page: Page): Locator => page.getByRole("dialog", { name: "Conflict" });

export const conflictVersion = (panel: Locator, version: ConflictVersion): Locator =>
	panel.getByTestId(`conflict-version-${version}`);

/**
 * A choice in the text keeps the panel open with the version marked; one the server decides (a deleted
 * article, a property) reloads the article and the panel goes with it.
 */
export const chooseConflictVersion = async (panel: Locator, version: ConflictVersion): Promise<void> => {
	await conflictVersion(panel, version).click();
	await expect(async () => {
		if (!(await panel.isVisible())) return;
		expect(await conflictVersion(panel, version).getAttribute("aria-checked")).toBe("true");
	}).toPass({ timeout: GIT_UI });
};

/** A tooltip left over the control that opened the panel takes the first Escape. */
export const closeConflictPanel = async (page: Page): Promise<void> => {
	await expect(async () => {
		if (await conflictPanel(page).isVisible()) await page.keyboard.press("Escape");
		await expect(conflictPanel(page)).toBeHidden({ timeout: 1000 });
	}).toPass({ timeout: GIT_UI });
};

/** The article's own fields (description, URL…) are decided from the stripe beside its path. */
export const takeSettingsVersion = async (page: Page, version: ConflictVersion): Promise<void> => {
	await page.getByTestId("article-settings-conflict").click();
	const panel = conflictPanel(page);
	await expect(panel).toBeVisible({ timeout: GIT_UI });
	await chooseConflictVersion(panel, version);
	await closeConflictPanel(page);
};
