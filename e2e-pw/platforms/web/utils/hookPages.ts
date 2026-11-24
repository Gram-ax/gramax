import type { Page, TestInfo } from "@playwright/test";
import type BaseSharedPage from "@shared-pom/page";
import { gotoWhenReady } from "@utils/navigation";
import CatalogPage from "@web/pom/catalog.page";
import { HomePage } from "@web/pom/home.page";

type HookFixtures = { sharedPage: Page; basePage: BaseSharedPage; startUrl: string };

// A hook gets only the worker's fixtures, so these do what `reset` and the page fixtures do before a test:
// open the file's start page, wait for the app and build the page object.
const openStartPage = async ({ sharedPage, basePage, startUrl }: HookFixtures) => {
	await gotoWhenReady(sharedPage, startUrl);
	await basePage.waitForLoad();
};

/** The `catalogPage` a `beforeAll` prepares the file's catalog on. */
export const hookCatalogPage = async (fixtures: HookFixtures, testInfo: TestInfo): Promise<CatalogPage> => {
	await openStartPage(fixtures);
	const catalogPage = new CatalogPage(fixtures.sharedPage, testInfo.project.use.baseURL!);
	await catalogPage.waitForLoad();
	return catalogPage;
};

/** The `homePage` a `beforeAll` clones the file's catalog from. */
export const hookHomePage = async (fixtures: HookFixtures, testInfo: TestInfo): Promise<HomePage> => {
	await openStartPage(fixtures);
	const homePage = new HomePage(fixtures.sharedPage, testInfo.project.use.baseURL!);
	await homePage.waitForLoad();
	await homePage.topBar.assertVisible();
	return homePage;
};
