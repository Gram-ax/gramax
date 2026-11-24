import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// gh#1021: a view shown as a table must fit the article: both of its borders are visible without scrolling
// the table sideways, whatever room the page has.

const article = (title: string) => `---\ntitle: ${title}\n---\n\n${title} text\n`;

catalogTest.use({
	startUrl: "/view-table-width/views",
	files: {
		"view-table-width": {
			"doc-root.yml": "title: View Table Width\n",
			views: {
				"_index.md": '---\ntitle: Views\n---\n\n<view defs="hierarchy=none" display="Table"/>\n',
				"one.md": article("Article one"),
				"two.md": article("Article two"),
			},
		},
	},
});

catalogTest(
	"a table view fits the article width and lays its columns out by their content",
	async ({ basePage, sharedPage }) => {
		await sharedPage.setViewportSize({ width: 1600, height: 900 });
		await basePage.waitForLoad();

		const table = sharedPage.getByRole("table").filter({ hasText: "Article one" });
		await expect(table).toBeVisible();

		const box = await table.evaluate((el: HTMLElement) => {
			const scroll = el.closest(".scrollableContent") as HTMLElement;
			return { overflow: scroll.scrollWidth - scroll.clientWidth };
		});
		expect.soft(box.overflow, "the table fits the article width").toBeLessThanOrEqual(0);

		// A single column of short titles: as wide as they are, not as wide as the article.
		const { tableWidth, articleWidth } = await table.evaluate((el: HTMLElement) => ({
			tableWidth: el.getBoundingClientRect().width,
			articleWidth: (el.closest(".ProseMirror") as HTMLElement).getBoundingClientRect().width,
		}));
		expect.soft(tableWidth, "the columns are laid out by their content").toBeLessThan(articleWidth / 2);
	},
);
