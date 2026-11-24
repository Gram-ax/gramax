import { expect } from "@playwright/test";
import { catalogNav, navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/markdown-playground",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.describe("Markdown formatting playground", () => {
	catalogTest(
		"the demo catalog opens on its articles, the one held first by `order: 0` first",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.waitForLoad();

			await catalogTest.step("the demo catalog opens on its articles", async () => {
				await expect.soft(navItem(sharedPage, "Стандартный вид")).toBeVisible();
				await expect.soft(navItem(sharedPage, "Диаграммы")).toBeVisible();
				await expect.soft(navItem(sharedPage, "Ссылки")).toBeVisible();
			});

			await catalogTest.step("the article held first by `order: 0` is first in the navigation", async () => {
				await expect(catalogNav(sharedPage).getByRole("listitem").first()).toContainText("Стандартный вид");
			});
		},
	);
});
