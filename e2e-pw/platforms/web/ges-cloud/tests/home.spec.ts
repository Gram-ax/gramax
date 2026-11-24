import { expect } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { HomePage } from "@web/pom/home.page";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import { GesCloudPublishDialogPom } from "../pom/publishDialog.pom";

gesCloudTest.describe("GES Cloud home page", () => {
	gesCloudTest(
		"opens an empty organization to the prepared owner",
		async ({ seededPage: page, seedAccount: { organizationId } }) => {
			const homePage = new HomePage(page, `https://${organizationId}.gramax.com`);

			await homePage.topBar.assertVisible();
			await homePage.topBar.getAddCatalog();
			// The workspace holds the tools catalog too: the home page, not the workspace, says the organization is empty.
			await expect(page.getByText("Welcome to Gramax!", { exact: true })).toBeVisible();
			// biome-ignore lint/plugin: the catalog card has no accessible name to select by yet
			await expect(page.locator("[data-catalog-card]")).toHaveCount(0);
		},
	);

	gesCloudTest("creates a local catalog and opens it", async ({ member, createCatalog }) => {
		const { catalogPage } = await createCatalog();

		await expect(new ArticleEditorPom(catalogPage).proseMirror).toBeVisible();
		await expect(new GesCloudPublishDialogPom(member.page).trigger).toHaveText("Publish catalog");
	});

	gesCloudTest("lists the new catalog on the home page", async ({ member, createCatalog }) => {
		const { name } = await createCatalog();

		await gotoWhenReady(member.page, `${member.organizationUrl}/`);

		// The card shows the catalog's display title ("Untitled"); the name is on the card's own attribute.
		// biome-ignore lint/plugin: the catalog card has no accessible name to select by yet
		const card = member.page.locator(`[data-catalog-card="${name}"]`);
		await expect(card).toBeVisible();
		await expect(card).toHaveAccessibleName(/Catalog is not published yet/);
	});
});
