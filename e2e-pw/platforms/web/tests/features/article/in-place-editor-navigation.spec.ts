import { expect } from "@playwright/test";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";

// A template or a fragment opens in place of the article, and the navigation closes it: the article
// comes back when the reader stays on it, the next page when the reader leaves.

catalogTest.use({
	startUrl: "/in-place/first",
	files: {
		"in-place": {
			"doc-root.yml": "title: In Place\n",
			"first.md": "---\ntitle: First\norder: 1\n---\n\nfirst body",
			"second.md": "---\ntitle: Second\norder: 2\n---\n\nsecond body",
			".gramax": {
				templates: { "place.md": "---\ntitle: Place Template\n---\n\ntemplate body" },
				fragments: { "place.md": "---\ntitle: Place Fragment\n---\n\nfragment body" },
			},
		},
	},
});

catalogTest.describe("Navigation with an editor open in place of the article", () => {
	catalogTest(
		"clicking the article on screen brings it back with what was typed in it",
		async ({ catalogPage, sharedPage }) => {
			await new ArticleEditorPom(catalogPage).rewrite("typed before the template");

			await sharedPage.getByTestId("article-templates").click();
			await sharedPage.getByRole("menuitem", { name: "Manage templates" }).click();
			await sharedPage.getByRole("dialog", { name: "Templates" }).getByText("Place Template").click();
			await expect(sharedPage.getByText("typed before the template")).toBeHidden();

			await navItem(sharedPage, "First").click();
			await expect(sharedPage.getByText("typed before the template")).toBeVisible();
		},
	);

	catalogTest(
		"deleting another article with a fragment open keeps the reader on the article",
		async ({ catalogPage, sharedPage }) => {
			await expect(sharedPage.getByText("first body")).toBeVisible();
			await new ArticleEditorPom(catalogPage).clickToolbar("semiBlocks");
			await sharedPage.getByRole("menuitem", { name: "Fragments" }).hover();
			await sharedPage.getByRole("menuitem", { name: "Manage fragments" }).click();
			await sharedPage.getByRole("dialog", { name: "Fragments" }).getByText("Place Fragment").click();
			await expect(sharedPage.getByText("first body")).toBeHidden();

			await catalogPage.deleteNavItem("Second");

			await expect(sharedPage).toHaveURL(/\/in-place\/first$/);
			await expect(sharedPage.getByText("first body")).toBeVisible();
		},
	);
});
