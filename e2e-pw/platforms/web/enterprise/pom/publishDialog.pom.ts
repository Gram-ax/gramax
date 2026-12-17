import { expect, type Locator, type Page } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import CatalogPage from "@web/pom/catalog.page";
import { HomePage } from "@web/pom/home.page";

const GROUP_PATH = "gramax-test";
const NEW_CATALOG_PATH = /^\/-\/-\/-\/-\/(?<name>untitled[\w-]*)/;

/** The stand's shared materials sync can fail at any moment of the run; its dialog makes everything below it inert. */
const sharedMaterialsError = (page: Page) =>
	page.getByRole("alertdialog", { name: "Failed to load shared materials", exact: true });

export const dismissSharedMaterialsError = async (page: Page) => {
	// The dialog may close on its own before the click; Playwright still waits for it to be gone.
	await page.addLocatorHandler(sharedMaterialsError(page), (error) =>
		error
			.getByRole("button", { name: "Close", exact: true })
			.click({ timeout: 2000 })
			.catch(() => {}),
	);
};

/**
 * That dialog, opening while a field is filled, sends the keys to the field focused before it: type again until the
 * field holds the value, and leave no field focused for the next one to spill into.
 */
export const typeInto = async (field: Locator, value: string) => {
	await expect(async () => {
		await field.fill(value, { timeout: 5000 });
		await expect(field).toHaveValue(value, { timeout: 1000 });
	}).toPass({ timeout: GIT_CALL });
	await field.blur();
};

const setCatalogTitle = async (page: Page, title: string) => {
	const catalogPage = new CatalogPage(page, "/");
	await catalogPage.openCatalogSettings();
	await typeInto(catalogPage.modal.getByRole("textbox", { name: "Catalog Title" }), title);
	await catalogPage.saveSettings();
};

export const createLocalCatalog = async (page: Page, title?: string) => {
	await gotoWhenReady(page, "/");
	// The home page of a loaded stand takes longer than one assertion budget to show the menu.
	let addCatalog: Awaited<ReturnType<HomePage["topBar"]["getAddCatalog"]>>;
	await expect(async () => {
		addCatalog = await new HomePage(page, "/").topBar.getAddCatalog();
	}).toPass({ timeout: GIT_CALL });
	await addCatalog.open();
	await (await addCatalog.findItemByTitle("Create new catalog")).click();
	await page.waitForURL((url) => NEW_CATALOG_PATH.test(url.pathname));
	if (title) await setCatalogTitle(page, title);
};

const publishDialog = (page: Page) => page.getByRole("dialog", { name: "Publish catalog", exact: true });

export const openPublishDialog = async (page: Page, title?: string) => {
	await createLocalCatalog(page, title);
	await page.getByTestId("connect-storage-trigger").click();
	const dialog = publishDialog(page);
	await expect(dialog).toBeVisible({ timeout: GIT_CALL });
	return dialog;
};

export const closePublishDialog = async (page: Page) => {
	const dialog = publishDialog(page);
	try {
		await expect(async () => {
			if (await dialog.isVisible()) await page.keyboard.press("Escape");
			await expect(dialog).toBeHidden({ timeout: 2000 });
		}).toPass({ timeout: GIT_CALL });
	} finally {
		await page.removeLocatorHandler(sharedMaterialsError(page));
	}
};

export const chooseGroup = async (dialog: Locator, page: Page, group: string | null = GROUP_PATH) => {
	const trigger = dialog.getByRole("combobox", { name: "Group", exact: true });
	const search = page.getByPlaceholder("Find", { exact: true });
	const option = group
		? page.getByRole("option", { name: group, exact: true })
		: page.getByRole("option").filter({ hasNotText: GROUP_PATH }).first();

	// The picker only renders one batch of options until the user scrolls or searches.
	await expect(async () => {
		if ((await trigger.getAttribute("aria-expanded", { timeout: 5000 })) !== "true")
			await trigger.click({ timeout: 5000 });
		await search.fill(group ?? "", { timeout: 5000 });
		await option.click({ timeout: 5000 });
	}).toPass({ timeout: GIT_CALL });
};
