import { expect, type Page } from "@playwright/test";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { GitPom } from "@web/pom/git.pom";
import { ARTICLE, ARTICLE_TITLE, prepareLinkedCatalog } from "../git/catalog-setup";

const repositoryHint = () => `Make sure the recipient has access to the repository in ${getTestRepoInfoFromEnv().host}`;

const openShare = async (page: Page) => {
	await page.getByRole("button", { name: "Share", exact: true }).click();
	return page.getByRole("dialog");
};

/** Copies the link of the level shown; the copied state stays a moment, so the next copy waits it out. */
const copyLink = async (page: Page) => {
	const popover = page.getByRole("dialog");
	const button = popover.getByRole("button", { name: "Copy link", exact: true });
	const copied = popover.getByRole("button", { name: "Link copied", exact: true });
	await expect(copied).toBeHidden();
	await button.click();
	await expect(copied).toBeVisible();
	return page.evaluate(() => navigator.clipboard.readText());
};

test.describe("Sharing a catalog published to Git storage", () => {
	test.beforeEach(async ({ catalogPage, sharedPage, tempRepoName }) => {
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: tempRepoName });
	});

	test("leaves access to the repository and offers the link to send", async ({ sharedPage }) => {
		const share = sharedPage.getByRole("button", { name: "Share", exact: true });

		await share.hover();
		const tooltip = sharedPage.getByRole("tooltip");
		await expect(tooltip).toContainText("Restricted access");
		await expect(tooltip).toContainText("Access is configured in the Git repository.");
		await sharedPage.mouse.move(0, 0);

		const popover = await openShare(sharedPage);
		await expect(popover.getByText(/^Copy the catalog or article link/)).toBeVisible();
		await expect(popover.getByRole("button", { name: "Copy link", exact: true })).toBeVisible();
		await expect(popover.getByText(repositoryHint(), { exact: false })).toBeVisible();
		await expect(popover.getByPlaceholder("Invite by name or email")).toHaveCount(0);
		await expect(popover.getByText(/^Users with access/)).toHaveCount(0);
	});

	test("warns about unpublished changes and leads to the publish panel", async ({ catalogPage, sharedPage }) => {
		const editor = new ArticleEditorPom(catalogPage);
		await editor.focus();
		await editor.type(" Edited");
		await editor.forceSave();

		const popover = await openShare(sharedPage);
		await expect(
			popover.getByText("There are unpublished changes. Recipients will not see them until you publish them."),
		).toBeVisible();
		await popover.getByRole("button", { name: "Go to publishing" }).click();

		await expect(new GitPom(sharedPage).publishTab).toBeVisible();
	});

	test("shows the open article on the article level", async ({ sharedPage }) => {
		const popover = await openShare(sharedPage);
		await popover.getByRole("tab", { name: "Article", exact: true }).click();

		await expect(popover.getByText(ARTICLE_TITLE, { exact: true })).toBeVisible();
		await expect(popover.getByText("Article in the Gramax knowledge base")).toBeVisible();
		await expect(popover.getByText(repositoryHint(), { exact: false })).toBeVisible();
	});

	test("copies the catalog link on the catalog level and the article link on the article level", async ({
		sharedPage,
		tempRepoName,
	}) => {
		const popover = await openShare(sharedPage);
		await popover.getByRole("tab", { name: "Catalog", exact: true }).click();
		const catalogLink = await copyLink(sharedPage);
		expect(catalogLink, "the catalog link leads to the catalog").toContain(tempRepoName);
		expect(catalogLink, "the catalog link is not the open article's address").not.toMatch(
			new RegExp(`/${ARTICLE}/?$`),
		);

		await popover.getByRole("tab", { name: "Article", exact: true }).click();
		expect(await copyLink(sharedPage), "the article link leads to the open article").toMatch(
			new RegExp(`/${ARTICLE}/?$`),
		);
	});
});
