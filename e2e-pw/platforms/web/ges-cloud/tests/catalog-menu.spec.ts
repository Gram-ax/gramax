import { expect } from "@playwright/test";
import type CatalogPage from "@web/pom/catalog.page";
import { publishTest } from "../fixtures/publish.fixture";

// The whole first level, in order: an item new to the menu fails here until someone decides it belongs in GES Cloud.
const LOCAL_CATALOG_MENU = [
	"Configure catalog",
	"Add to favorite",
	"Inbox",
	"Report",
	"Check for errors",
	"Delete catalog",
];

// The organization owner may configure the catalog's access, so «Configure permissions» is here.
const PUBLISHED_CATALOG_MENU = [
	"Configure catalog",
	"Add to favorite",
	"Inbox",
	"Report",
	"Check for errors",
	"Delete from device",
	"Delete from space",
];

const expectCatalogMenu = async (catalogPage: CatalogPage, titles: string[]) => {
	const actions = await catalogPage.getCatalogActions();
	await actions.open();
	await expect
		.poll(async () => (await actions.getItems()).map((item) => item.title), { message: "catalog menu items" })
		.toEqual(titles);
};

publishTest.describe("GES Cloud catalog menu", () => {
	publishTest("lists the actions of a local catalog", async ({ createCatalog }) => {
		const { catalogPage } = await createCatalog();

		await expectCatalogMenu(catalogPage, LOCAL_CATALOG_MENU);
	});

	publishTest("lists the actions of a published catalog", async ({ member, createCatalog, publishCatalog }) => {
		// Publishing pushes to the external GitLab through GES.
		publishTest.setTimeout(240_000);
		const { catalogPage } = await createCatalog();
		const repositoryName = await publishCatalog(`E2E Catalog menu ${Date.now().toString(36)}`);
		await member.page.waitForURL((url) => url.pathname.includes(`/${repositoryName}/`));

		await expectCatalogMenu(catalogPage, PUBLISHED_CATALOG_MENU);
	});
});
