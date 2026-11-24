import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";

// An article with no title in its frontmatter takes the title from the H1 it starts with, and the first
// save moves that H1 into the frontmatter.

const ARTICLE_FILE = "h1-title/article.md";

catalogTest.use({
	startUrl: "/-/-/-/-/h1-title/article",
	files: {
		"h1-title": {
			".doc-root.yaml": "title: H1 Title\n",
			"article.md": "# Article H1\n\ntest\n",
		},
	},
});

catalogTest("editing the article stores its H1-derived title as a property", async ({ catalogPage }) => {
	await expect(catalogPage.navItem("Article H1")).toBeVisible();
	expect(await catalogPage.readFile(ARTICLE_FILE)).not.toContain("title:");

	const editor = new ArticleEditorPom(catalogPage);
	await editor.bottom().click();
	await editor.type("Content");
	await editor.forceSave();

	await expect
		.poll(() => catalogPage.readFile(ARTICLE_FILE))
		.toBe("---\ntitle: Article H1\n---\n\ntest\n\nContent\n");
	await expect(catalogPage.navItem("Article H1")).toBeVisible();
});
