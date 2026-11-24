import { expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_UI } from "@utils/budgets";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { ARTICLE_TEXT, prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const UNTITLED_ROW = "Untitled";
const TITLE = "Tariffs";
const TITLE_CHECK = "Title";
const TITLE_RULE = "An article must have a title";
const MARK = "Errors and warnings in the article: 1";

let catalogName: string;

/** The workspace's «Проверка на ошибки» levels, as GES hands them over from `error-check.yaml`. */
const setErrorCheck = async (page: Page, errorCheck: Record<string, string>) => {
	await page.evaluate(async (errorCheck) => {
		const app = await window.app!;
		const workspaceConfig = app.wm.getWorkspaceConfig(app.wm.current().path())?.config;
		if (!workspaceConfig) throw new Error("Workspace config is not available");
		workspaceConfig.update({ ...workspaceConfig.inner(), errorCheck });
		await workspaceConfig.save();
	}, errorCheck);
	await page.reload({ waitUntil: "domcontentloaded" });
};

/** The link goes in behind the editor; retyping a paragraph through it is what lets git see the change. */
const addBrokenLink = async (catalogPage: CatalogPage, text: string, path: string) => {
	const editor = new ArticleEditorPom(catalogPage);
	// rewrite waits for the first line on screen, so a plain line goes first: the link would be raw Markdown there
	await editor.setMarkdown(`${ARTICLE_TEXT}\n\n[${text}](${path})\n\n${text} pending\n`);
	await editor.rewrite(`${text} edited`);
};

test.describe("the publish panel checks the articles it publishes", () => {
	test("links a catalog", async ({ catalogPage, sharedPage, tempRepoName }) => {
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });
		await catalogPage.git().closePublish();
		await setErrorCheck(sharedPage, { title: "error" });
	});

	test("a new untitled article is marked as an error and blocks Publish", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.createRootArticle();

		const git = catalogPage.git();
		await git.openPublish();

		const badge = git.publishTab.getByRole("button", { name: MARK });
		await expect(badge).toBeVisible({ timeout: GIT_CALL });
		await expect(git.publishTab.getByLabel("1 error in 1 article")).toHaveText("1");
		await expect(git.publishButton).toBeDisabled();

		await badge.hover();
		const popover = sharedPage.getByTestId("publish-check-popover");
		await expect(popover.getByRole("heading", { name: "Error check", exact: true })).toBeVisible();
		await expect(popover.getByRole("listitem")).toHaveText(`${TITLE_CHECK}. ${TITLE_RULE}`);

		// The reason belongs to the whole publish control, not to the button inside it.
		await git.publishTab.getByTestId("publish-action").hover();
		await expect(popover).toBeHidden();
		await expect(sharedPage.getByRole("tooltip")).toHaveText("Fix the errors in 1 article");
	});

	test("clearing the untitled article's checkbox unblocks Publish for the other articles", async ({
		catalogPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await new ArticleEditorPom(catalogPage).rewrite("Edited next to the untitled article");
		const git = catalogPage.git();
		await git.openPublish();
		const checkbox = git.publishTab.getByRole("checkbox", { name: UNTITLED_ROW, exact: true });

		await checkbox.click();
		await expect(checkbox).not.toBeChecked();
		await expect(git.publishButton).toBeEnabled();

		await checkbox.click();
		await expect(checkbox).toBeChecked();
		await expect(git.publishButton).toBeDisabled();
	});

	test("the Error check title opens the error check with the untitled article", async ({
		catalogPage,
		sharedPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		const git = catalogPage.git();
		await git.openPublish();
		await git.publishTab.getByRole("button", { name: "Error check" }).click();

		const dialog = sharedPage.getByRole("dialog", { name: "Error check" });
		await expect(dialog.getByText(TITLE_RULE, { exact: true })).toBeVisible({ timeout: GIT_CALL });
		await sharedPage.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
	});

	test("a title clears the mark and unblocks Publish", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, "untitled"));
		// The title is the editor's first block; an untitled article shows only its placeholder there.
		await sharedPage.getByRole("textbox").getByRole("paragraph").first().click();
		await sharedPage.keyboard.type(TITLE);
		await sharedPage.keyboard.press("Enter");
		await expect(sharedPage).toHaveURL(/\/tariffs$/, { timeout: GIT_UI });

		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishTab.getByText(TITLE, { exact: true })).toBeVisible({ timeout: GIT_CALL });
		await expect(git.publishTab.getByRole("status").getByRole("img", { name: "No errors" })).toBeVisible({
			timeout: GIT_CALL,
		});
		await expect(git.publishTab.getByRole("button", { name: /^Errors and warnings in the article/ })).toHaveCount(
			0,
		);
		await expect(git.publishButton).toBeEnabled();
	});

	test("a broken link is a warning and does not stop the publish", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		const git = catalogPage.git();
		await addBrokenLink(catalogPage, "Limits", "./limits.md");

		await git.openPublish();
		await expect(git.publishTab.getByRole("button", { name: MARK })).toBeVisible({ timeout: GIT_CALL });
		await expect(git.publishTab.getByLabel("1 warning")).toHaveText("1");
		await expect(git.publishButton).toBeEnabled();

		await git.publish();
		await git.assertNothingToPublish();
	});

	test("an ignored rule is neither shown in the panel nor in the error check", async ({
		catalogPage,
		sharedPage,
	}) => {
		await setErrorCheck(sharedPage, { title: "error", links: "ignore" });
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		const git = catalogPage.git();
		await addBrokenLink(catalogPage, "Quotas", "./quotas.md");

		await git.openPublish();
		await expect(git.publishTab.getByRole("status").getByRole("img", { name: "No errors" })).toBeVisible({
			timeout: GIT_CALL,
		});
		await git.publishTab.getByRole("button", { name: "Error check" }).click();
		const dialog = sharedPage.getByRole("dialog", { name: "Error check" });
		await expect(dialog.getByRole("button", { name: TITLE_CHECK, exact: true })).toBeVisible({ timeout: GIT_CALL });
		await expect(dialog.getByRole("button", { name: "Links", exact: true })).toHaveCount(0);
		await expect(dialog.getByRole("heading", { name: /^Links/ })).toHaveCount(0);
	});
});
