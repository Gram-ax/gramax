import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// A catalog folder taken out of its repository keeps the versions its root file lists. With no repository
// to read them from, the catalog has no versions — the app still has to start.

catalogTest.use({
	startUrl: "/unversioned/start",
	files: {
		unversioned: {
			".doc-root.yaml": "title: Unversioned\nversions: []\n",
			"start.md": "---\ntitle: Start\n---\n\nstart body",
		},
	},
});

catalogTest(
	"a catalog that lists versions but has no repository opens after a reload",
	async ({ basePage, sharedPage }) => {
		await expect(sharedPage.getByText("start body")).toBeVisible();

		await sharedPage.reload();
		await basePage.waitForLoad();

		await expect(sharedPage.getByText("start body")).toBeVisible();
	},
);
