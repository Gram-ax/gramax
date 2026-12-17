import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const SEARCH_WORKER = /modulithSearch\.web\.worker/;

catalogTest.use({
	startUrl: "/search-catalog/alpha",
	files: {
		"search-catalog": {
			"doc-root.yml": "title: Search Catalog\n",
			"alpha.md": "---\ntitle: Alpha\norder: 1\n---\n\nAlpha body text.",
		},
	},
});

catalogTest.describe("App start and the search worker", () => {
	catalogTest("an article opens while the search worker does not answer", async ({ sharedPage }) => {
		await sharedPage.route(SEARCH_WORKER, () => {});
		await sharedPage.reload();

		await expect(sharedPage.getByText("Alpha body text.")).toBeVisible();
	});

	catalogTest("a search worker that fails to load leaves the app working", async ({ catalogPage, sharedPage }) => {
		await sharedPage.route(SEARCH_WORKER, (route) => route.abort());
		await sharedPage.reload();
		await expect(sharedPage.getByText("Alpha body text.")).toBeVisible();

		const search = catalogPage.search();
		await search.open();
		await search.query("Alpha");

		await expect(sharedPage.getByText("The search could not be initiated.")).toBeVisible();
	});
});
