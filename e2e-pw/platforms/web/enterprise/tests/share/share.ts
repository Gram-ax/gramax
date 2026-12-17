import { expect, type Locator, type Page } from "@playwright/test";
import { loadedCard, openHome } from "../catalog-delete/catalogCards";

/** GES answers the catalog's access settings here; the share popover asks for them when the user may see them. */
export const isResourceConfigRequest = (url: string) =>
	new URL(url).pathname.endsWith("/enterprise/config/resources/getOne");

export const openCatalog = async (page: Page, title: string) => {
	await openHome(page, title);
	await loadedCard(page, title).click();
	await expect(page).toHaveURL(new RegExp(`/${title}(/|$)`));
};

export const shareButton = (page: Page) => page.getByRole("button", { name: "Share", exact: true });

/**
 * Saves drafted access entries. GES sends invitations when its database is available; without it the
 * same access change is saved without a notification.
 */
export const saveInvitationsButton = (popover: Locator) =>
	popover.getByRole("button", { name: /^(?:Send invitations?|Save)$/ });

/** The status of the catalog's access is the title of the share button's tooltip. */
export const expectShareStatus = async (page: Page, title: string) => {
	await shareButton(page).hover();
	await expect(page.getByRole("tooltip")).toContainText(title);
	await page.mouse.move(0, 0);
};

export const openShare = async (page: Page) => {
	await shareButton(page).click();
	const popover = page.getByRole("dialog");
	await expect(popover.getByRole("radio", { name: "Share", exact: true })).toBeVisible();
	return popover;
};
