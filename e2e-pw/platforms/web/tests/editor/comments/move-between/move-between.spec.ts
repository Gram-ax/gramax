import { expect, type Locator, type Page } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

/**
 * The arrows of the comment popover move through the article's comments the same way the comment list
 * does: they scroll to the comment and open it from its element in the article. A comment inside a
 * collapsed note has no box until the note is open, and a comment on a note sits on the note itself,
 * not on one of its children, and a comment on an inactive tab is hidden until its tab is switched on —
 * all of them used to open with the popover in the top-left corner of the window.
 */
catalogTest.use({
	startUrl: "/-/-/-/-/collapsed/notes",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const commentPopover = (page: Page) => page.getByRole("dialog", { name: "Comment", exact: true });

const expectOpenedNextToIts = async (page: Page, target: Locator, text: string) => {
	await expect(target).toBeVisible();
	await expect(commentPopover(page).getByText(text)).toBeVisible();

	await expect
		.poll(async () => {
			const targetBox = await target.boundingBox();
			const popoverBox = await commentPopover(page).boundingBox();
			const gapBelow = Math.abs(popoverBox.y - (targetBox.y + targetBox.height));
			const gapAbove = Math.abs(targetBox.y - (popoverBox.y + popoverBox.height));
			return Math.min(gapBelow, gapAbove);
		})
		.toBeLessThan(40);
};

catalogTest.describe("Moving to another comment from the comment popover", () => {
	catalogTest(
		"opens a comment on a note, inside a collapsed note and on an inactive tab next to them",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.waitForLoad();

			const heading = sharedPage
				.getByRole("heading", { name: "Заголовок с комментарием", exact: true })
				.getByText("Заголовок с комментарием", { exact: true });
			await heading.click();
			await expectOpenedNextToIts(sharedPage, heading, "Комментарий в заголовке");

			await commentPopover(sharedPage).getByRole("button", { name: "Previous comment" }).click();
			await expectOpenedNextToIts(
				sharedPage,
				sharedPage.getByText("Заметка с комментарием на ней", { exact: true }),
				"Комментарий на заметке",
			);

			await commentPopover(sharedPage).getByRole("button", { name: "Previous comment" }).click();
			await expectOpenedNextToIts(
				sharedPage,
				sharedPage.getByText("комментарием внутри свёрнутой заметки", { exact: true }),
				"Комментарий в свёрнутой заметке",
			);

			await commentPopover(sharedPage).getByRole("button", { name: "Previous comment" }).click();
			await expectOpenedNextToIts(
				sharedPage,
				sharedPage.getByText("комментарием на неактивной вкладке", { exact: true }),
				"Комментарий на неактивной вкладке",
			);
		},
	);
});
