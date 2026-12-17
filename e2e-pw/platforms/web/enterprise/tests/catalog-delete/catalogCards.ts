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
 * The worker keeps its sign-in across files, but the workspace may have been reset: a listed catalog is
 * not necessarily on the device. Load it before checking deletion of the local copy, without reloading a clone.
 */
export const openHome = async (page: Page, title: string) => {
	const isHome = () => new URL(page.url()).pathname === "/";
	if (!isHome()) await gotoWhenReady(page, "/");
	const actions = actionsOf(loadedCard(page, title));
	const load = page
		.getByRole("group", { name: title, exact: true })
		.getByRole("button", { name: "Load", exact: true });
	await expect(actions.or(load)).toBeAttached({ timeout: CATALOG_OPEN });
	if (await load.isVisible()) {
		await load.click();
		await expect
			.poll(async () => !isHome() || (await actions.count()) > 0, {
				message: `The loaded catalog "${title}" appears on the home page or opens`,
				timeout: CATALOG_OPEN,
			})
			.toBe(true);
		// Load can still open the catalog if the clone already exists when the request arrives.
		if (!isHome()) await gotoWhenReady(page, "/");
	}
	await expect(actions).toBeAttached({ timeout: CATALOG_OPEN });
};

export const openCardMenu = async (page: Page, title: string) => {
	const card = loadedCard(page, title);
	await card.hover();
	await actionsOf(card).click();
};
