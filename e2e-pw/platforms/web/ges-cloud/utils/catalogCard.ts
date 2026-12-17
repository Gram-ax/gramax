import { expect, type Page } from "@playwright/test";
import { CATALOG_OPEN } from "@utils/budgets";

/** A loaded card is a button holding the catalog's title; a card still to load is a group with a Load button. */
const loadedCard = (page: Page, title: string) =>
	page.getByRole("button").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

const isHome = (page: Page) => new URL(page.url()).pathname === "/";

/**
 * Loads the catalog from its home page card and opens it, as a reader does: the clone keeps the home page,
 * and the loaded card leads into the catalog.
 */
export const loadAndOpenCatalog = async (page: Page, title: string) => {
	await page
		.getByRole("group", { name: title, exact: true })
		.getByRole("button", { name: "Load", exact: true })
		.click();
	const card = loadedCard(page, title);
	// Only a ready card has the actions: one still opening after the clone, or one with a clone error, has none.
	const actions = card.getByRole("button", { name: "Catalog actions", exact: true, includeHidden: true });
	await expect
		.poll(async () => !isHome(page) || (await actions.count()) > 0, {
			message: `The loaded catalog "${title}" appears on the home page or opens`,
			timeout: CATALOG_OPEN,
		})
		.toBe(true);
	// Load still opens the catalog when the clone already exists as the request arrives.
	if (isHome(page)) await card.click();
};
