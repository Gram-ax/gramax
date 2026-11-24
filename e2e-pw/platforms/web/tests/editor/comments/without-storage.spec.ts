import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";

/**
 * The fixture catalog is local and has no storage behind it — exactly the state in which the
 * comment button used to be grey. A comment left here carries no author: the name arrives later,
 * when an account appears, so until then the comment signs itself as "You".
 */
catalogTest.use({
	startUrl: "/commenting/sandbox",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const TEXT = "Заметка до появления команды";
const BODY = "Тут нужен пример";

catalogTest.describe("A comment in a catalog with no storage", () => {
	catalogTest("is left, shown and counted", async ({ catalogPage, sharedPage }) => {
		const editor = new ArticleEditorPom(catalogPage);
		await catalogPage.waitForLoad();

		await editor.setMarkdown(`${TEXT}(*)`);
		await editor.focus();
		await editor.press("ControlOrMeta+A");

		await sharedPage.getByTestId("tb-comment").click();
		await sharedPage.getByRole("textbox", { name: "Leave a comment" }).first().click();
		await sharedPage.keyboard.type(BODY);
		// the input closes once the comment is committed; reading it back before that races the save
		await sharedPage.keyboard.press("ControlOrMeta+Enter");
		await expect(sharedPage.getByRole("textbox", { name: "Leave a comment" }).first()).toBeHidden();

		await editor.press("Home");
		await sharedPage.getByText(TEXT, { exact: true }).first().click();

		const popover = sharedPage.getByRole("dialog", { name: "Comment" }).first();
		await expect(popover.getByText(BODY)).toBeVisible();
		// nobody has signed it yet, and in a catalog without an account every comment is yours
		await expect(popover.getByText("You", { exact: true })).toBeVisible();

		await sharedPage.keyboard.press("Escape");

		// the article reloads from the file: a comment with no author has to survive the round trip
		// and still be counted next to the article in the tree
		await sharedPage.reload();
		await catalogPage.waitForLoad();

		await sharedPage.getByText(TEXT, { exact: true }).first().click();
		await expect(popover.getByText(BODY)).toBeVisible();
		await expect(catalogPage.navItem("Песочница")).toContainText("1");
	});
});
