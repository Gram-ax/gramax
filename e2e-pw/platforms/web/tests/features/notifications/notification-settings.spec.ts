import { expect, test } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const START_URL = "/-/-/-/-/notifications-test/test-article";

catalogTest.use({
	startUrl: START_URL,
	files: {
		"notifications-test": {
			"doc-root.yml": "title: Notifications Test\nsyntax: xml\n",
			"test-article.md": "---\ntitle: Test Article\n---\n\nSome content here.",
		},
	},
});

test.describe("Notification Settings", () => {
	catalogTest("article settings hide notifications without enterprise", async ({ catalogPage, sharedPage }) => {
		await catalogPage.openArticleProps("Test Article");
		const dialog = sharedPage.getByRole("dialog", { name: "Article settings", exact: true });
		await expect(dialog).toBeVisible();
		await expect(dialog.getByRole("button", { name: "My subscription", exact: true })).toHaveCount(0);
		await expect(dialog.getByRole("button", { name: "Subscribers", exact: true })).toHaveCount(0);
	});

	catalogTest("catalog settings hide notifications without enterprise", async ({ catalogPage, sharedPage }) => {
		await catalogPage.openCatalogSettings();
		const dialog = sharedPage.getByRole("dialog", { name: "Catalog Settings", exact: true });
		await expect(dialog).toBeVisible();
		await expect(dialog.getByRole("button", { name: "My subscription", exact: true })).toHaveCount(0);
		await expect(dialog.getByRole("button", { name: "Subscribers", exact: true })).toHaveCount(0);
	});
});
