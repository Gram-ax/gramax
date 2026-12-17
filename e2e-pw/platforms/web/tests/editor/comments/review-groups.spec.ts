import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/commenting/prepared",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const ARTICLE_TITLE = "Готовые комментарии";
// The newest comment of the article: the list puts it first, right under the group header.
const NEWEST_COMMENT = "Комментарий внутри ячейки таблицы.";

catalogTest.describe("Groups of the comments review", () => {
	catalogTest("collapse and expand by their header", async ({ sharedPage }) => {
		await sharedPage.getByRole("button", { name: "Comments review" }).click();
		const panel = sharedPage.getByRole("dialog").filter({ has: sharedPage.getByText("Comments", { exact: true }) });
		await expect(panel).toBeVisible();

		await panel.getByRole("tab", { name: /^All catalog/ }).click();
		await panel.getByRole("button", { name: "View", exact: true }).click();
		await sharedPage.getByRole("radio", { name: "By article" }).click();
		await sharedPage.keyboard.press("Escape");

		const group = panel.getByRole("button", { name: new RegExp(`^${ARTICLE_TITLE}`) });
		await expect(group).toHaveAttribute("aria-expanded", "true");
		await expect(panel.getByText(NEWEST_COMMENT, { exact: true })).toBeVisible();

		await group.click();
		await expect(group).toHaveAttribute("aria-expanded", "false");
		await expect(panel.getByText(NEWEST_COMMENT, { exact: true })).toBeHidden();

		await group.click();
		await expect(group).toHaveAttribute("aria-expanded", "true");
		await expect(panel.getByText(NEWEST_COMMENT, { exact: true })).toBeVisible();
	});
});
