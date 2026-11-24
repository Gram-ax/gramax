import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { ARTICLE_TITLE, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;

/**
 * A diagram made in the editor used to be a second file beside the article, and this file used to
 * check that the two published together. The source now lives in the article itself, so what is
 * worth checking is the opposite: that publishing an article with a diagram pushes one file and not
 * two, and that nothing is left behind waiting for a second commit.
 */
test.describe("publish an article that holds a diagram", () => {
	test("links a fresh catalog to its repository", async ({ catalogPage, sharedPage, tempRepoName }) => {
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });

		const git = catalogPage.git();
		await git.assertNothingToPublish();
		await git.closePublish();
	});

	test("a mermaid diagram is written into the article, not into a file beside it", async ({
		catalogPage,
		sharedPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const editor = new ArticleEditorPom(catalogPage);
		await editor.setMarkdown("(*)");
		await editor.focus();

		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "Mermaid" }).click();

		await expect(sharedPage.getByRole("figure", { name: "Diagram" }).first()).toBeVisible();
		await editor.assertMarkdownContains(/```mermaid/);
	});

	test("the publish tab shows the article and nothing beside it", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const git = catalogPage.git();
		await git.openPublish();

		await expect(git.publishTab.getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: GIT_CALL });

		await git.toggleDiffExtendedMode();
		await expect(git.publishTab.getByText(/\.mermaid/)).toHaveCount(0);
	});

	test("publishing pushes the article in one commit", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const git = catalogPage.git();
		await git.publish("e2e: publish an article with a diagram");

		await git.assertNothingToPublish();
	});
});
