import { expect } from "@playwright/test";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/markdown-playground",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.describe("Markdown formatting playground", () => {
	catalogTest("the demo catalog opens on its articles", async ({ catalogPage, sharedPage }) => {
		await catalogPage.waitForLoad();

		await expect(navItem(sharedPage, "Стандартный вид")).toBeVisible();
		await expect(navItem(sharedPage, "Диаграммы")).toBeVisible();
		await expect(navItem(sharedPage, "Ссылки")).toBeVisible();
	});

	catalogTest(
		"the article held first by `order: 0` is first in the navigation",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.waitForLoad();

			const navigation = sharedPage.locator('[data-qa^="catalog-navigation"]');
			await expect(navigation.first()).toBeVisible();

			expect((await navigation.allInnerTexts())[0]).toContain("Стандартный вид");
		},
	);
});
