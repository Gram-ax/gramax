import { homeTest } from "@web/fixtures/home.fixture";
import { expect, type Locator, type Page } from "playwright/test";

homeTest.use({});

type MarkedWindow = Window & { notReloaded?: boolean };

const openExperimentalTab = async (page: Page) => {
	const trigger = page.getByTestId("top-menu").getByRole("button").last();
	await expect(trigger).toBeVisible();
	await trigger.click({ force: true });
	await page.getByRole("menuitem", { name: /^(Settings|Настройки)$/ }).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: "Experimental", exact: true }).click();
	return dialog;
};

const firstToggle = (dialog: Locator) => dialog.getByRole("main").getByRole("switch").first();

const flip = async (toggle: Locator) => {
	const checked = await toggle.getAttribute("aria-checked");
	await toggle.click();
	await expect(toggle).not.toHaveAttribute("aria-checked", checked ?? "");
};

const markPage = (page: Page) =>
	page.evaluate(() => {
		(window as MarkedWindow).notReloaded = true;
	});

const isSamePage = (page: Page) => page.evaluate(() => (window as MarkedWindow).notReloaded === true);

homeTest.describe("Experimental features in app settings", () => {
	homeTest.describe.configure({ mode: "serial" });

	homeTest("switching to another tab after a toggle does not reload the page", async ({ sharedPage }) => {
		const dialog = await openExperimentalTab(sharedPage);
		await markPage(sharedPage);
		await flip(firstToggle(dialog));

		await dialog.getByRole("button", { name: "General", exact: true }).click();
		await expect(dialog.getByRole("main").getByRole("combobox").first()).toBeVisible();
		expect(await isSamePage(sharedPage)).toBe(true);

		await dialog.getByRole("button", { name: "Experimental", exact: true }).click();
		await flip(firstToggle(dialog));
		await sharedPage.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(sharedPage.getByTestId("top-menu")).toBeVisible();
		expect(await isSamePage(sharedPage)).toBe(true);
	});

	homeTest("closing the settings after a toggle reloads the page", async ({ sharedPage }) => {
		let dialog = await openExperimentalTab(sharedPage);
		await markPage(sharedPage);
		await flip(firstToggle(dialog));
		await dialog.getByRole("button", { name: "General", exact: true }).click();
		await sharedPage.keyboard.press("Escape");
		await expect(async () => expect(await isSamePage(sharedPage)).toBe(false)).toPass({ timeout: 10_000 });

		dialog = await openExperimentalTab(sharedPage);
		await markPage(sharedPage);
		await flip(firstToggle(dialog));
		await sharedPage.keyboard.press("Escape");
		await expect(async () => expect(await isSamePage(sharedPage)).toBe(false)).toPass({ timeout: 10_000 });
	});
});
