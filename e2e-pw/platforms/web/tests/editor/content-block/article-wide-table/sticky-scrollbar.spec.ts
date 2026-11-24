import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect, type Page } from "playwright/test";

/**
 * The horizontal scrollbar of a wide table stays at the bottom of the screen, above the article toolbar,
 * while the table is on screen, and goes back under the last row at the table end.
 *
 * Headless Chromium hides scrollbars, so the bar is scrolled by `scrollLeft`, not dragged.
 */
catalogTest.use({
	startUrl: "/wide-table/wide",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const TOOLBAR_GAP = 4;

const open = async (page: Page) => {
	await page.setViewportSize({ width: 1300, height: 900 });
	await page.reload();
	await expect(page.getByTestId("sticky-scrollbar").first()).toBeAttached({ timeout: 30_000 });
};

const measure = (page: Page) =>
	page.evaluate(() => {
		const bar = document.querySelector<HTMLElement>("[data-testid=sticky-scrollbar]");
		const scroll = document.querySelector<HTMLElement>(".article-layout .scrollableContent");
		const toolbar = document.querySelector<HTMLElement>("[data-toolbar=bottom]");
		return {
			bar: bar.getBoundingClientRect().toJSON() as DOMRect,
			barScrollLeft: bar.scrollLeft,
			scroll: scroll.getBoundingClientRect().toJSON() as DOMRect,
			scrollLeft: scroll.scrollLeft,
			nativeScrollbar: scroll.offsetHeight - scroll.clientHeight,
			toolbarTop: toolbar.getBoundingClientRect().top,
		};
	});

catalogTest.describe("Sticky scrollbar of a wide table", () => {
	catalogTest(
		"is absent on a table that fits, stays above the toolbar while the table goes on below the screen and lies under the last row at the table end",
		async ({ sharedPage }) => {
			await open(sharedPage);

			await catalogTest.step("is absent on a table that fits", async () => {
				const wrappers = await sharedPage.evaluate(() =>
					[...document.querySelectorAll<HTMLElement>(".article-layout .width-wrapper")].map((wrapper) => {
						const scroll = wrapper.querySelector<HTMLElement>(":scope > .scrollableContent");
						return {
							overflows: scroll.scrollWidth > scroll.clientWidth,
							hasBar: !!wrapper.querySelector(":scope > [data-testid=sticky-scrollbar]"),
						};
					}),
				);

				expect.soft(wrappers.some((wrapper) => !wrapper.overflows)).toBe(true);
				for (const wrapper of wrappers) expect.soft(wrapper.hasBar).toBe(wrapper.overflows);
			});

			await catalogTest.step("stays above the toolbar while the table goes on below the screen", async () => {
				await expect(async () => {
					const { bar, toolbarTop, nativeScrollbar } = await measure(sharedPage);
					expect(bar.bottom).toBeCloseTo(toolbarTop - TOOLBAR_GAP, 0);
					expect(nativeScrollbar).toBe(0);
				}).toPass();

				await sharedPage.mouse.move(700, 500);
				await sharedPage.mouse.wheel(0, 600);

				await expect(async () => {
					const { bar, toolbarTop } = await measure(sharedPage);
					expect(bar.bottom).toBeCloseTo(toolbarTop - TOOLBAR_GAP, 0);
				}).toPass();
			});

			await catalogTest.step("lies under the last row at the table end", async () => {
				await sharedPage
					.getByTestId("table")
					.first()
					.getByRole("row")
					.last()
					.evaluate((row) => row.scrollIntoView({ block: "center" }));

				await expect(async () => {
					const { bar, scroll } = await measure(sharedPage);
					expect(bar.bottom).toBeCloseTo(scroll.bottom, 0);
				}).toPass();
			});
		},
	);

	catalogTest("scrolls the table, and follows it", async ({ sharedPage }) => {
		await open(sharedPage);

		await sharedPage
			.getByTestId("sticky-scrollbar")
			.first()
			.evaluate((bar) => {
				bar.scrollLeft = 300;
			});
		await expect.poll(async () => (await measure(sharedPage)).scrollLeft).toBe(300);

		await sharedPage.mouse.move(700, 500);
		await sharedPage.mouse.wheel(400, 0);
		await expect.poll(async () => (await measure(sharedPage)).barScrollLeft).toBe(700);
	});
});
