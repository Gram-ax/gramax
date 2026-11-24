import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { ARTICLE_TITLE, catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";
import { listRepoStashes, readRepoState } from "../stash/stash-helpers";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const BRANCH = "dev";
const EDITED_TEXT = "Written on master, carried over to dev";

// A second article, the same on both branches: the cases below carry one unpublished edit of it
// back and forth, and an edit of the seed article would collide with what `dev` already published.
// Named to sort after the seed article: a checkout lands on the first article of the catalog, and
// the cases above expect that to stay the seed one.
const NOTES = "todo";
const NOTES_TITLE = "Todo";
const DRAFT_TEXT = "A draft that travels between the branches";

let catalogName: string;

test.describe("checkout with local changes", () => {
	// The checkout preference lives in localStorage and the browser context is worker-scoped: a
	// "do not transfer" left behind here would refuse every dirty checkout of the specs that follow.
	test.afterAll(async ({ sharedPage }) => {
		await sharedPage.evaluate(() => window.localStorage.removeItem("branch-checkout-settings"));
	});

	test("links a fresh catalog and branches off master", async ({ catalogPage, sharedPage, tempRepoName }) => {
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: catalogFiles(catalogName, { [`${NOTES}.md`]: `---\ntitle: ${NOTES_TITLE}\n---\n\nB\n` }),
		});

		const git = catalogPage.git();
		await git.createBranch(BRANCH);
		await git.switchBranch("master");
		await git.assertCurrentBranch("master");
	});

	test("unpublished changes follow the checkout", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const editor = new ArticleEditorPom(catalogPage);
		await editor.setMarkdown(EDITED_TEXT);
		await editor.assertMarkdownContains(EDITED_TEXT);

		const git = catalogPage.git();
		await git.switchBranch(BRANCH);
		await git.assertCurrentBranch(BRANCH);

		const content = await catalogPage.currentArticleContent();
		expect(content.md).toContain(EDITED_TEXT);

		// The change arriving is only half of it: the stash that carried it has to be gone and the
		// repository back in its default state, or the next load applies the same stash a second time.
		expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
		expect(await listRepoStashes(sharedPage, catalogName)).toEqual([]);
	});

	test("the carried-over change is published on the branch it landed on", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, BRANCH));

		const git = catalogPage.git();
		await git.assertCurrentBranch(BRANCH);

		await git.openPublish();
		await expect(git.publishTab.getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: GIT_CALL });

		await git.publish("e2e: publish the carried-over change");
		await git.assertNothingToPublish();
	});

	test("a clean checkout switches without asking", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, BRANCH));

		const git = catalogPage.git();
		await git.assertCurrentBranch(BRANCH);
		await git.startCheckout("master");

		await git.assertCurrentBranch("master");
		await expect(git.transferDialog).toHaveCount(0);
		await expect(git.blockedDialog).toHaveCount(0);
	});

	test("cancelling the transfer dialog keeps the branch and the changes", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, NOTES));

		const editor = new ArticleEditorPom(catalogPage);
		await editor.setMarkdown(DRAFT_TEXT);
		await editor.assertMarkdownContains(DRAFT_TEXT);

		const git = catalogPage.git();
		await git.startCheckout(BRANCH);

		const dialog = git.transferDialog;
		await expect(dialog).toBeVisible();
		await expect(dialog.getByRole("button", { name: "Transfer", exact: true })).toBeVisible();
		await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
		await expect(dialog.getByRole("switch")).toHaveCount(0);
		await dialog.getByRole("button", { name: "Cancel" }).click();

		await expect(dialog).toBeHidden();
		await git.assertCurrentBranch("master");
		await editor.assertMarkdownContains(DRAFT_TEXT);
	});

	test("hiding the dialog is remembered for the next dirty checkout", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, NOTES));

		const git = catalogPage.git();
		await git.startCheckout(BRANCH);

		const dialog = git.transferDialog;
		await expect(dialog.getByText("We'll remember your choice")).toBeVisible();
		await dialog.getByRole("checkbox").click();
		await dialog.getByRole("button", { name: "Transfer", exact: true }).click();
		await git.assertCurrentBranch(BRANCH);

		expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
		expect(await listRepoStashes(sharedPage, catalogName)).toEqual([]);

		// A checkout leaves the app on the first article of the catalog, so the draft is read where it lives.
		const editor = new ArticleEditorPom(catalogPage);
		await catalogPage.goto(remoteCatalogUrl(catalogName, NOTES, BRANCH));
		await editor.assertMarkdownContains(DRAFT_TEXT);

		await git.startCheckout("master");

		await git.assertCurrentBranch("master");
		await expect(git.transferDialog).toHaveCount(0);
		expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
		expect(await listRepoStashes(sharedPage, catalogName)).toEqual([]);

		await catalogPage.goto(remoteCatalogUrl(catalogName, NOTES));
		await editor.assertMarkdownContains(DRAFT_TEXT);
	});

	test("with transferring switched off a dirty checkout is refused", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, NOTES));

		const git = catalogPage.git();
		await git.setTransferChanges(false);

		await git.startCheckout(BRANCH);

		const dialog = git.blockedDialog;
		await expect(dialog).toBeVisible();
		await expect(dialog.getByRole("button", { name: "Transfer", exact: true })).toHaveCount(0);
		await expect(dialog.getByRole("checkbox")).toHaveCount(0);
		await dialog.getByRole("button", { name: "Close" }).click();

		await expect(dialog).toBeHidden();
		await git.assertCurrentBranch("master");
		await new ArticleEditorPom(catalogPage).assertMarkdownContains(DRAFT_TEXT);
	});

	test("with transferring switched off a clean checkout still works", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, NOTES));

		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishTab.getByText(NOTES_TITLE, { exact: true })).toBeVisible({ timeout: GIT_CALL });
		await git.publish("e2e: publish before a clean checkout");
		await git.assertNothingToPublish();
		await git.closePublish();

		await git.startCheckout(BRANCH);

		await git.assertCurrentBranch(BRANCH);
		await expect(git.blockedDialog).toHaveCount(0);

		await git.setTransferChanges(true);
	});
});
