import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const ROWS = 60;

const longTable = [
	"| Name | Value | Note |",
	"|---|---|---|",
	...Array.from({ length: ROWS }, (_, i) => `| Row ${i + 1} | ${i + 1} | Note ${i + 1} |`),
].join("\n");

editorTest.describe("Table sticky header", () => {
	editorTest(
		"header row stays at the top of the article while a long table scrolls",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown(longTable);
			await editor.forceSave();
			await sharedPage.reload();

			const scroller = sharedPage.getByTestId("article-scroll-container");
			const table = editor.body.locator('table[data-header="row"]');
			const headerRow = table.locator("tbody > tr").first();
			await expect(table.locator("tbody > tr")).toHaveCount(ROWS + 1);
			await expect(headerRow).toContainText("Name");

			await table
				.locator("tbody > tr")
				.nth(ROWS / 2)
				.scrollIntoViewIfNeeded();
			await scroller.hover();
			await sharedPage.mouse.wheel(0, 200);
			await expect(sharedPage.locator('.sticky-table-wrapper[data-sticky-row-active="true"]')).toHaveCount(1);

			const scrollerHandle = await scroller.elementHandle();
			const offset = () =>
				headerRow.evaluate(
					(row, s) => row.getBoundingClientRect().top - s.getBoundingClientRect().top,
					scrollerHandle,
				);
			await expect.poll(offset).toBeGreaterThanOrEqual(0);
			expect(await offset()).toBeLessThan(100);

			// Read in the same task as the scroll: scroll handlers have not run yet, so this is where the
			// browser itself paints the stuck row in the next frame — no catching up a frame later.
			const offsetRightAfterScroll = await headerRow.evaluate((row, s) => {
				const before = row.getBoundingClientRect().top - s.getBoundingClientRect().top;
				s.scrollBy(0, 50);
				return { before, after: row.getBoundingClientRect().top - s.getBoundingClientRect().top };
			}, scrollerHandle);
			expect(offsetRightAfterScroll.after).toBeCloseTo(offsetRightAfterScroll.before, 0);
		},
	);
});
