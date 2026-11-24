import { expect } from "@playwright/test";
import { homeTest as test } from "@web/fixtures/home.fixture";

const TITLE = "Local Docs";

test.use({
	files: {
		"local-docs": {
			".doc-root.yaml": `title: ${TITLE}\n`,
			"article.md": "# Article\n",
		},
	},
});

test.describe("Catalog without a space", () => {
	test("carries the not-published badge and is deleted with the single Delete catalog item", async ({
		homePage,
		sharedPage,
	}) => {
		await homePage.workspace.assertHasCatalogs(["local-docs"]);

		await test.step("carries the not-published badge on its card", async () => {
			await expect.soft(sharedPage.getByLabel("Catalog is not published yet")).toBeVisible();
		});

		await test.step("is deleted with the single Delete catalog item", async () => {
			await sharedPage.getByText(TITLE).hover();
			await sharedPage.getByRole("button", { name: "Catalog actions", exact: true }).click();

			await expect(sharedPage.getByRole("menuitem", { name: "Delete catalog" })).toBeVisible();
			await expect(sharedPage.getByRole("menuitem", { name: "Delete from device" })).toHaveCount(0);
			await expect(sharedPage.getByRole("menuitem", { name: "Delete from space" })).toHaveCount(0);

			await sharedPage.getByRole("menuitem", { name: "Delete catalog" }).click();
			await sharedPage.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

			await homePage.workspace.assertHasCatalogs([]);
			await expect(sharedPage.getByText(TITLE)).toHaveCount(0);
		});
	});
});
