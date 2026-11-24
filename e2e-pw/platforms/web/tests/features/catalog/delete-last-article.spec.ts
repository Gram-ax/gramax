import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/last-article-catalog",
	files: {
		"last-article-catalog": {
			"doc-root.yml": "title: Last Article Catalog\n",
			"_index.md": "---\ntitle: Root Article\n---\n\nroot",
			"only.md": "---\ntitle: Only\n---\n\nonly",
		},
	},
});

catalogTest("deleting the last article leaves the navigation empty", async ({ catalogPage }) => {
	const rows = catalogPage.articleTree.getByRole("listitem");
	await expect(rows).toHaveCount(1);

	await catalogPage.deleteNavItem("Only");

	await expect(rows).toHaveCount(0);
});
