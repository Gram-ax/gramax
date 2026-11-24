import { expect } from "@playwright/test";
import { baseTest as test } from "@web/fixtures/base.fixture";

const missingCatalogPath = "/-/-/-/-/no-such-catalog/no-such-article";

test.describe("Catalog not found page", () => {
	test("renders the catalog-not-found page instead of a blank screen", async ({ sharedPage, basePage }) => {
		const uncaught: string[] = [];
		sharedPage.on("pageerror", (error) => uncaught.push(error.message));

		await sharedPage.goto(missingCatalogPath, { waitUntil: "domcontentloaded" });
		await basePage.waitForLoad();

		await expect(sharedPage.getByRole("heading", { name: "Catalog not found" })).toBeVisible();
		await expect(sharedPage.getByText("Check the link, or pick a catalog from the list.")).toBeVisible();
		expect(uncaught.filter((message) => message.includes("Cannot read properties of null"))).toEqual([]);
	});
});
