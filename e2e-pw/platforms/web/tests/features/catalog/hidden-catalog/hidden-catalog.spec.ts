import { expect } from "@playwright/test";
import { CATALOG_REINDEX } from "@utils/budgets";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { hiddenCatalogFiles } from "./hiddenCatalogFiles";

catalogTest.use({ startUrl: "/open-docs/guide", files: hiddenCatalogFiles });

catalogTest.describe("Hidden catalog", () => {
	catalogTest("stays off the home page, and its articles do not open by a direct link", async ({ catalogPage }) => {
		const page = catalogPage.raw;

		await catalogPage.goto("/");
		await expect(page.getByText("Open Docs")).toBeVisible();
		await expect(page.getByText("Closed Kit")).toHaveCount(0);

		await catalogPage.goto("/closed-kit/recipe");
		await expect(page.getByText("Article not found")).toBeVisible();
		await expect(page.getByText("zanzibar walnut in the drawer.")).toHaveCount(0);
	});

	catalogTest("keeps its articles out of the search in all catalogs", async ({ catalogPage }) => {
		const search = catalogPage.search();
		await search.open();
		await search.modal.getByRole("button", { name: "In this catalog" }).click();
		await catalogPage.raw.getByRole("menuitemradio", { name: "In all catalogs" }).click();
		await search.query("zanzibar");

		await expect(search.articleResult("Open guide").first()).toBeVisible({ timeout: CATALOG_REINDEX });
		await expect(search.articleResult("Closed recipe")).toHaveCount(0);
	});
});
