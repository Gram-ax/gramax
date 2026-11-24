import { catalogTest } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";
import { expect, type Page } from "playwright/test";

/**
 * A menu hands focus back to its trigger when it closes, and Radix opens a tooltip on every focus of its trigger
 * that no pointer press on the trigger itself preceded. So a mouse user who picked «Inbox» from the catalog
 * actions menu got the «Catalog actions» hint over a button the cursor never touched (GitHub #1032). The
 * hint stays for keyboard focus: there it is the only way to learn what an icon button does.
 */

catalogTest.use({
	startUrl: "/tooltip-focus",
	files: {
		"tooltip-focus": {
			".doc-root.yml": "title: Tooltip Focus\nsyntax: xml\nsupportedLanguages: []\n",
			"_index.md": '---\ntitle: "Tooltip Focus"\n---\n\nКорень каталога.\n',
			"1-first.md": '---\ntitle: "Первая статья"\n---\n\nТекст.\n',
		} satisfies FileTree,
	},
});

const catalogActionsTooltip = (page: Page) => page.getByRole("tooltip", { name: "Catalog actions" });

// Radix opens a focus tooltip without its hover delay, in the render that handles the focus.
// Two frames after that are enough for the content to be in the document if it is going to be.
const afterTwoFrames = (page: Page) =>
	page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

catalogTest.describe("Tooltip of the catalog actions button", () => {
	catalogTest(
		"stays hidden when a menu item picked with the mouse returns focus to the button",
		async ({ sharedPage, catalogPage }) => {
			const actions = await catalogPage.getCatalogActions();
			await actions.open();
			await sharedPage.getByRole("menuitem", { name: "Inbox" }).click();
			await actions.assertContentHidden();

			await expect(sharedPage.getByTestId("catalog-actions")).toBeFocused();
			await afterTwoFrames(sharedPage);
			await expect(catalogActionsTooltip(sharedPage)).toHaveCount(0);

			await sharedPage.keyboard.press("Escape");
		},
	);

	catalogTest(
		"still shows when the button gets focus back from the keyboard",
		async ({ sharedPage, catalogPage }) => {
			await catalogPage.getCatalogActions();
			const trigger = sharedPage.getByTestId("catalog-actions");

			await trigger.focus();
			await sharedPage.keyboard.press("Enter");
			await expect(sharedPage.getByRole("menuitem", { name: "Inbox" })).toBeVisible();
			await sharedPage.keyboard.press("Escape");

			await expect(trigger).toBeFocused();
			await expect(catalogActionsTooltip(sharedPage)).toBeVisible();
		},
	);
});
