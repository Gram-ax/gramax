import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/test-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.describe("creating a child article preserves parent tree state", () => {
	catalogTest(
		"a child article keeps its parent category expanded and becomes active and selected in the nav tree",
		async ({ sharedPage, catalogPage }) => {
			const leafArticle = catalogPage.navItem("Leaf Article");

			await catalogPage.navItemChevron("Child Category").click();
			await expect(leafArticle).toBeVisible();

			await catalogPage.createChildArticle("Child Category");

			await catalogTest.step("parent category stays expanded after adding a child article", async () => {
				await expect.soft(leafArticle).toBeVisible();
			});

			await catalogTest.step(
				"newly created child article becomes active and selected in the nav tree",
				async () => {
					await expect(sharedPage).toHaveURL(/untitled/);
					// Active nav items are not wrapped in a link; verify the new item is present but not a link
					await expect.soft(sharedPage.getByText("Untitled", { exact: true })).toBeVisible();
					await expect
						.soft(sharedPage.getByRole("link", { name: "Untitled", exact: true }))
						.not.toBeAttached();
				},
			);
		},
	);

	catalogTest(
		"a child article is created under a leaf article, and another inside the freshly created one",
		async ({ sharedPage, catalogPage }) => {
			await catalogPage.navItemChevron("Child Category").click();

			await catalogTest.step("a child article is created under a leaf article", async () => {
				await catalogPage.createChildArticle("Leaf Article");

				// The leaf article is turned into a category and the new article lands inside it.
				await expect(sharedPage).toHaveURL(/\/parent-category\/child-category\/leaf-article\/untitled$/);
				expect.soft((await catalogPage.currentArticleContent()).md.trim()).toBe("");
			});

			await catalogTest.step("a child article is created inside the freshly created one", async () => {
				await catalogPage.createChildArticle("Untitled");

				await expect(sharedPage).toHaveURL(/\/child-category\/leaf-article\/untitled\/untitled$/);
				expect((await catalogPage.currentArticleContent()).md.trim()).toBe("");
			});
		},
	);

	catalogTest(
		"a branch opened by navigation closes after creating a sibling article higher up",
		async ({ sharedPage, catalogPage }) => {
			const leafInNav = catalogPage.navItem("Leaf Article");

			await sharedPage.goto("/-/-/-/-/test-catalog/parent-category/child-category/leaf-article");
			await expect(leafInNav).toBeVisible();

			await catalogPage.createChildArticle("Parent Category");

			await expect(leafInNav).not.toBeVisible();
		},
	);
});
