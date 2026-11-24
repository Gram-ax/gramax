import { expect, type Page } from "@playwright/test";
import { CATALOG_OPEN } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import CatalogPage from "@web/pom/catalog.page";

const DELETE_ITEM = /^Delete (catalog|from device|from space)$/;

export const deleteItems = (page: Page) => page.getByRole("menuitem", { name: DELETE_ITEM });

/** A loaded card is a button holding the catalog's title. */
export const loadedCard = (page: Page, title: string) =>
	page.getByRole("button").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

/** The trigger stays invisible until the card is hovered, so hidden ones count too. */
export const actionsOf = (card: ReturnType<typeof loadedCard>) =>
	card.getByRole("button", { name: "Catalog actions", exact: true, includeHidden: true });

export const openCatalogMenu = async (page: Page, baseURL: string, title: string) => {
	await loadedCard(page, title).click();
	await expect(page).toHaveURL(new RegExp(`/${title}(/|$)`));
	const menu = await new CatalogPage(page, baseURL).getCatalogActions();
	await menu.open();
};

/**
 * The stand clones the role's catalogs on the first sign-in; the card is usable once its menu exists.
 * A reload while that clone runs leaves a broken repository, so the page already home is not reloaded.
 */
export const openHome = async (page: Page, title: string) => {
	if (new URL(page.url()).pathname !== "/") await gotoWhenReady(page, "/");
	await expect(actionsOf(loadedCard(page, title))).toBeAttached({ timeout: CATALOG_OPEN });
};

export const openCardMenu = async (page: Page, title: string) => {
	const card = loadedCard(page, title);
	await card.hover();
	await actionsOf(card).click();
};
