import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { ARTICLE, ARTICLE_TITLE, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;

const COMMENTS_FILE = `${ARTICLE}.comments.yaml`;

/**
 * A comment on a block (a note, a code block, an image) used to leave `<article>.comments.yaml` out of
 * the article's resources: the publish tab listed the file apart from the article, the simple view hid
 * it, and publishing the article alone left the comment behind. Once turned on, the advanced view stays
 * on (it is persisted): only it shows a comments file nobody took along.
 */
test.describe("publish an article with a comment on a block", () => {
	test("links a fresh catalog to its repository", async ({ catalogPage, sharedPage, tempRepoName }) => {
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });

		const git = catalogPage.git();
		await git.assertNothingToPublish();
		await git.closePublish();
	});

	test("a comment on a note wraps the note in the article", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const editor = new ArticleEditorPom(catalogPage);
		await editor.setMarkdown('<note type="info">\n  (*)текст\n</note>');

		const toolbar = sharedPage.locator('[role="article-inline-toolbar"]');
		await toolbar.getByRole("button", { name: "Leave a comment" }).click();

		const input = sharedPage.getByRole("textbox", { name: "Leave a comment" }).first();
		await input.click();
		await sharedPage.keyboard.type("block comment");
		// the input closes once the comment is committed; reading the file before that races the save
		await sharedPage.keyboard.press("ControlOrMeta+Enter");
		await expect(input).toBeHidden();

		await editor.forceSave();
		await editor.assertMarkdownContains(/^<comment id="[^"]+">\n {2}<note type="info">/);
	});

	test("the comments file is listed under the article, without a checkbox of its own", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const git = catalogPage.git();
		await git.openPublish();

		await expect(git.publishTab.getByRole("checkbox", { name: ARTICLE_TITLE, exact: true })).toBeVisible({
			timeout: GIT_CALL,
		});
		await git.toggleDiffExtendedMode();

		await expect(git.publishTab.getByText(COMMENTS_FILE, { exact: true })).toBeVisible();
		await expect(git.publishTab.getByRole("checkbox", { name: COMMENTS_FILE })).toHaveCount(0);
	});

	test("publishing the article alone takes its comments along", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const git = catalogPage.git();
		await git.openPublish();

		const selectAll = git.publishTab.getByRole("checkbox", { name: "(select all)" });
		const article = git.publishTab.getByRole("checkbox", { name: ARTICLE_TITLE, exact: true });
		await expect(selectAll).toBeChecked({ timeout: GIT_CALL });
		await selectAll.click();
		await expect(article).not.toBeChecked();
		await article.click();
		await expect(article).toBeChecked();

		await git.publish("e2e: publish an article with a comment on a block");

		await git.assertNothingToPublish();
	});
});
