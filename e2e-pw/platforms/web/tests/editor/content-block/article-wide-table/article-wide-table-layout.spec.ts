import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect } from "playwright/test";

catalogTest.use({
	startUrl: "/wide-table/wide",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.describe("A wide article table next to the navigation", () => {
	for (const width of [1300, 1920]) {
		catalogTest(
			`Collapses both panels and keeps the last table column accessible at ${width}px`,
			async ({ sharedPage, catalogPage }) => {
				await sharedPage.setViewportSize({ width: 1920, height: 900 });
				await sharedPage.evaluate(() => localStorage.setItem("SidebarsIsPin", "true"));
				await sharedPage.reload();
				await catalogPage.waitForLoad();
				const rightNavigation = sharedPage.getByRole("complementary");
				const table = sharedPage.getByRole("table").first();
				await expect(table).toBeVisible();
				await expect(rightNavigation).toBeVisible();

				await sharedPage.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
				await sharedPage.setViewportSize({ width, height: 900 });
				await expect(rightNavigation).toBeHidden();
				await table.getByRole("row").nth(1).getByRole("cell").first().hover();
				await sharedPage.mouse.wheel(6000, 0);
				await expect(table.getByRole("cell", { name: "9f2ac41b", exact: true }).first()).toBeInViewport({
					ratio: 1,
				});

				await sharedPage.reload();
				await catalogPage.waitForLoad();
				await expect(table).toBeVisible();
				await expect(rightNavigation).toBeHidden();
				await sharedPage.setViewportSize({ width: 1920, height: 900 });
				await sharedPage.getByRole("button", { name: "Expand sidebar", exact: true }).click();
				await expect(rightNavigation).toBeVisible();
				await sharedPage.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
				await expect(rightNavigation).toBeHidden();
			},
		);
	}
});
