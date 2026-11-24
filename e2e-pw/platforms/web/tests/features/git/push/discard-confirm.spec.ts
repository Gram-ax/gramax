import { expect, type Locator } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { ARTICLE_TITLE, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;

const editAndOpenPublish = async (catalogPage: CatalogPage, text: string) => {
	await catalogPage.goto(remoteCatalogUrl(catalogName));
	const git = catalogPage.git();
	await git.closePublish();

	const editor = new ArticleEditorPom(catalogPage);
	await editor.rewrite(text);
	await editor.assertMarkdownContains(text);

	await git.openPublish();
	const row = git.publishTab.getByText(ARTICLE_TITLE, { exact: true });
	await expect(row).toBeVisible({ timeout: GIT_CALL });
	return { git, row };
};

const expectAnchoredBelow = async (popover: Locator, anchor: Locator) => {
	const [popoverBox, anchorBox] = await Promise.all([popover.boundingBox(), anchor.boundingBox()]);
	expect(popoverBox, "popover is rendered").not.toBeNull();
	expect(anchorBox, "anchor is rendered").not.toBeNull();
	expect(
		Math.abs(popoverBox.x + popoverBox.width - (anchorBox.x + anchorBox.width)),
		"popover aligns with the button",
	).toBeLessThan(16);
	expect(popoverBox.y - (anchorBox.y + anchorBox.height), "popover opens right under the button").toBeLessThan(24);
};

test.describe("publish panel discard confirmation", () => {
	test("links a fresh catalog to its repository", async ({ catalogPage, sharedPage, tempRepoName }) => {
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });

		const git = catalogPage.git();
		await git.assertNothingToPublish();
		await git.closePublish();
	});

	test("Escape keeps the change", async ({ catalogPage, sharedPage }) => {
		const { git, row } = await editAndOpenPublish(catalogPage, "Kept after Escape");

		await row.hover();
		const discard = git.publishTab.getByRole("button", { name: "Discard changes", exact: true });
		await discard.click();

		const popover = sharedPage.getByRole("alertdialog", { name: "Discard selected changes?" });
		await expect(popover).toBeVisible();
		await popover.hover();
		await expectAnchoredBelow(popover, discard);

		await sharedPage.keyboard.press("Escape");
		await expect(popover).toBeHidden();
		await expect(row).toBeVisible();
	});

	test("clicking outside keeps the change", async ({ catalogPage, sharedPage }) => {
		const { git, row } = await editAndOpenPublish(catalogPage, "Kept after outside click");

		await row.hover();
		await git.publishTab.getByRole("button", { name: "Discard changes", exact: true }).click();
		const popover = sharedPage.getByRole("alertdialog", { name: "Discard selected changes?" });
		await expect(popover).toBeVisible();

		await sharedPage.getByText("Kept after outside click", { exact: true }).click();
		await expect(popover).toBeHidden();
		await expect(row).toBeVisible();
	});

	test("confirming discards the file", async ({ catalogPage, sharedPage }) => {
		const { git, row } = await editAndOpenPublish(catalogPage, "Discarded after confirm");

		await row.hover();
		await git.publishTab.getByRole("button", { name: "Discard changes", exact: true }).click();
		const popover = sharedPage.getByRole("alertdialog", { name: "Discard selected changes?" });
		await popover.getByRole("button", { name: "Discard" }).click();

		await expect(popover).toBeHidden();
		await git.assertNothingToPublish();
	});

	test("Shift+click discards without asking", async ({ catalogPage, sharedPage }) => {
		const { git, row } = await editAndOpenPublish(catalogPage, "Discarded by Shift+click");

		await row.hover();
		await git.publishTab
			.getByRole("button", { name: "Discard changes", exact: true })
			.click({ modifiers: ["Shift"] });

		await git.assertNothingToPublish();
		await expect(sharedPage.getByRole("alertdialog")).toHaveCount(0);
	});

	test("select-all discard asks and discards everything", async ({ catalogPage, sharedPage }) => {
		const { git } = await editAndOpenPublish(catalogPage, "Discarded from select all");

		await git.publishTab.getByText("(select all)", { exact: true }).hover();
		await git.publishTab.getByRole("button", { name: "Discard selected changes", exact: true }).click();
		const popover = sharedPage.getByRole("alertdialog", { name: "Discard selected changes?" });
		await popover.getByRole("button", { name: "Discard" }).click();

		await expect(git.publishTab).toBeHidden({ timeout: GIT_CALL });
		await git.assertNothingToPublish();
	});
});
