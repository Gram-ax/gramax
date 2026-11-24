import { expect } from "@playwright/test";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { deleteItems, openCardMenu, openCatalogMenu, openHome } from "./catalogCards";

const FROM_DEVICE = "Delete from device";
const FROM_SPACE = "Delete from space";

/**
 * A published catalog in a GES space: everyone deletes their copy from the device, only who configures
 * the catalog deletes it from the space. The role is worker-wide, hence a file per role.
 */
export const describeDeleteAccess = (who: string, catalog: string, fromSpace: boolean) => {
	const offered = fromSpace ? [FROM_DEVICE, FROM_SPACE] : [FROM_DEVICE];

	test.describe(`Deleting ${catalog} by ${who}`, () => {
		// The worker's page is shared: a menu left open would cover the next test's card.
		test.afterEach(async ({ sharedPage }) => {
			await sharedPage.keyboard.press("Escape");
		});

		test(`the card menu offers ${offered.join(" and ")}`, async ({ sharedPage }) => {
			await openHome(sharedPage, catalog);
			await openCardMenu(sharedPage, catalog);

			await expect(deleteItems(sharedPage)).toHaveText(offered);
		});

		test(`the catalog menu offers ${offered.join(" and ")}`, async ({ sharedPage, baseURL }) => {
			await openHome(sharedPage, catalog);
			await openCatalogMenu(sharedPage, baseURL!, catalog);

			await expect(deleteItems(sharedPage)).toHaveText(offered);
		});
	});
};
