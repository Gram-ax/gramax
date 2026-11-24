import { expect, type Locator } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE_TITLE, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const KEPT_TEXT = "Kept until the discard is confirmed";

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
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });

		const git = catalogPage.git();
		await git.assertNothingToPublish();
		await git.closePublish();
	});

	test("a discarded change comes back with Undo right after", async ({ catalogPage, sharedPage }) => {
		const { git, row } = await editAndOpenPublish(catalogPage, "Brought back by undo");

		await row.hover();
		await git.publishTab
			.getByRole("button", { name: "Discard changes", exact: true })
			.click({ modifiers: ["Shift"] });
		await git.assertNothingToPublish();

		const toast = sharedPage.getByText("Changes discarded", { exact: true });
		await expect(toast).toBeVisible();
		await sharedPage.getByRole("button", { name: "Undo", exact: true }).click();

		await new ArticleEditorPom(catalogPage).assertMarkdownContains("Brought back by undo");
		await git.openPublish();
		await expect(git.publishTab.getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: GIT_CALL });
	});

	test("the discard confirmation keeps the change until it is confirmed, and Shift+click skips it", async ({
		catalogPage,
		sharedPage,
	}) => {
		test.setTimeout(210_000); // 3 × 63 s, the medians of the five tests merged here, rounded up to 30 s

		// Escape and the outside click leave the change in place, so the confirmation takes the same one.
		const { git, row } = await editAndOpenPublish(catalogPage, KEPT_TEXT);
		const discard = git.publishTab.getByRole("button", { name: "Discard changes", exact: true });
		const popover = sharedPage.getByRole("alertdialog", { name: "Discard selected changes?" });

		await test.step("Escape keeps the change", async () => {
			await row.hover();
			await discard.click();

			await expect(popover).toBeVisible();
			await popover.hover();
			await expectAnchoredBelow(popover, discard);

			await sharedPage.keyboard.press("Escape");
			await expect(popover).toBeHidden();
			await expect(row).toBeVisible();
		});

		await test.step("clicking outside keeps the change", async () => {
			await row.hover();
			await discard.click();
			await expect(popover).toBeVisible();

			await sharedPage.getByText(KEPT_TEXT, { exact: true }).click();
			await expect(popover).toBeHidden();
			await expect(row).toBeVisible();
		});

		await test.step("confirming discards the file", async () => {
			await row.hover();
			await discard.click();
			await popover.getByRole("button", { name: "Discard" }).click();

			await expect(popover).toBeHidden();
			await git.assertNothingToPublish();
		});

		await test.step("Shift+click discards without asking", async () => {
			const { row: shiftRow } = await editAndOpenPublish(catalogPage, "Discarded by Shift+click");

			await shiftRow.hover();
			await discard.click({ modifiers: ["Shift"] });

			await git.assertNothingToPublish();
			await expect.soft(sharedPage.getByRole("alertdialog")).toHaveCount(0);
		});

		await test.step("select-all discard asks and discards everything", async () => {
			await editAndOpenPublish(catalogPage, "Discarded from select all");

			await git.publishTab.getByText("(select all)", { exact: true }).hover();
			await git.publishTab.getByRole("button", { name: "Discard selected changes", exact: true }).click();
			await popover.getByRole("button", { name: "Discard" }).click();

			await expect(git.publishTab).toBeHidden({ timeout: GIT_CALL });
			await git.assertNothingToPublish();
		});
	});
});
