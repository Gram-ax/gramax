import { expect } from "@playwright/test";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";

// An article whose file already has its name keeps it when the title changes: the save only rewrites
// the frontmatter. The tree learns about a title from the rename event, so that save has to send one
// too — or the file holds the new title while the tree keeps the old one until a reload.

catalogTest.use({
	startUrl: "/title-nav/old",
	files: {
		"title-nav": {
			"doc-root.yml": "title: Title Nav\n",
			"old.md": "---\ntitle: Old title\norder: 1\n---\n\nbody\n",
			"other.md": "---\ntitle: Other\norder: 2\n---\n\nother body\n",
		},
	},
});

const readFile = (catalogPage: CatalogPage, path: string) =>
	catalogPage.evaluateOnApp(async (path) => {
		const { wm } = await window.app!;
		return await wm.current().getFileProvider().read(window.debug.intoPath(path));
	}, path);

catalogTest("an edited title of a named article reaches the tree", async ({ basePage, catalogPage, sharedPage }) => {
	const editor = new ArticleEditorPom(catalogPage);
	await basePage.waitForLoad();
	await expect(navItem(sharedPage, "Old title")).toBeVisible();

	const title = sharedPage.getByTestId("article-editor").getByRole("paragraph").first();
	await title.click();
	await sharedPage.keyboard.press("End");
	await sharedPage.keyboard.type(" edited");
	await editor.body.getByRole("paragraph").last().click();
	await editor.forceSave();

	await expect.poll(() => readFile(catalogPage, "title-nav/old.md")).toContain("title: Old title edited");
	await expect(navItem(sharedPage, "Old title edited"), "the tree shows the saved title").toBeVisible();
	await expect(navItem(sharedPage, "Old title")).toBeHidden();
});
