import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect, type Page } from "playwright/test";

/**
 * A wide table in article text, on screen, next to the left navigation.
 *
 * With the left navigation unpinned the article stays centred, and on a catalog viewport of 1284px and wider
 * `CatalogViewportLayout` hands the empty strip on the left over as `--article-free-left-space`. `WidthWrapper`
 * spends it: a table that does not fit the article keeps its right edge and grows to the left, up to 16px from
 * the edge of the catalog viewport. With the navigation pinned the strip is the navigation itself, so the
 * variable is not set and the table must not slide under it.
 *
 * 1300px is the width where the free space is actually needed. The fixture's eighteen-column table lays its
 * columns out by their content and keeps whole words (about 2200px wide), so it is wider than the article column
 * and the free space together: the wrapper spends all of the free space and the table scrolls the rest sideways.
 *
 * The left navigation's state survives a reload through `localStorage` (`SidebarsIsPin`), and the bootstrap
 * script applies it to `<html data-left-sidebar-pinned>` before the first paint — so each step sets the state
 * it needs instead of inheriting the one a previous test left in the shared page.
 */
catalogTest.use({
	startUrl: "/wide-table/wide",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const VIEWPORT = { width: 1300, height: 900 };
const EDGE_GAP = 16;

const openWithLeftNavigation = async (page: Page, pinned: boolean) => {
	await page.setViewportSize(VIEWPORT);
	await page.evaluate((value) => localStorage.setItem("SidebarsIsPin", String(value)), pinned);
	await page.reload();
	// biome-ignore lint/plugin: the pinned state is a data attribute on the <html> root, which has no role to select by
	await expect(page.locator("html")).toHaveAttribute("data-left-sidebar-pinned", String(pinned));
	await expect(page.getByTestId("table").first()).toBeVisible({ timeout: 30_000 });
};

const measure = (page: Page) =>
	page.evaluate(() => {
		const columnsOf = (wrapper: HTMLElement) => wrapper.querySelector("table")?.rows[0]?.cells.length ?? 0;
		const wrappers = [...document.querySelectorAll<HTMLElement>(".article-layout .width-wrapper")];
		const wide = wrappers.find((wrapper) => columnsOf(wrapper) === 18);
		const narrow = wrappers.find((wrapper) => columnsOf(wrapper) > 0 && columnsOf(wrapper) <= 4);
		const scroll = wide?.querySelector<HTMLElement>(".scrollableContent");
		const viewport = document.querySelector<HTMLElement>(".catalog-viewport-content");
		const text = document.querySelector<HTMLElement>(".article-layout .ProseMirror");
		const sidebar = document.querySelector<HTMLElement>("[data-sidebar=sidebar]");
		if (!wide || !narrow || !scroll || !viewport || !text || !sidebar) return null;

		const viewportStyle = getComputedStyle(viewport);
		return {
			wide: wide.getBoundingClientRect().toJSON() as DOMRect,
			narrow: narrow.getBoundingClientRect().toJSON() as DOMRect,
			text: text.getBoundingClientRect().toJSON() as DOMRect,
			viewport: viewport.getBoundingClientRect().toJSON() as DOMRect,
			sidebar: sidebar.getBoundingClientRect().toJSON() as DOMRect,
			hiddenByScroll: scroll.scrollWidth - scroll.clientWidth,
			freeLeftSpace: viewportStyle.getPropertyValue("--article-free-left-space").trim(),
			rightNavigationWidth: Number.parseFloat(viewportStyle.getPropertyValue("--catalog-right-navigation-width")),
		};
	});

catalogTest.describe("A wide article table next to the left navigation", () => {
	catalogTest(
		"Takes the free space on the left and keeps a narrow table in the text column when the navigation is unpinned, and stays clear of the pinned navigation",
		async ({ sharedPage }) => {
			await openWithLeftNavigation(sharedPage, false);

			await catalogTest.step("Takes the free space on the left when the navigation is unpinned", async () => {
				await expect
					.soft(async () => {
						const box = await measure(sharedPage);
						expect(box).not.toBeNull();
						const { wide, text, viewport, hiddenByScroll, freeLeftSpace, rightNavigationWidth } = box!;

						expect(freeLeftSpace).not.toBe("");
						// Without the free space the table would stay centred in the article and scroll sideways.
						expect(wide.left).toBeLessThan(text.left - 100);
						// The table is wider than any strip it could get, so it spends all of it: down to the edge gap.
						expect(wide.left).toBeGreaterThanOrEqual(viewport.left + EDGE_GAP - 1);
						expect(wide.left).toBeLessThanOrEqual(viewport.left + EDGE_GAP + 1);
						expect(wide.right).toBeLessThanOrEqual(viewport.right - rightNavigationWidth + 1);
						// Its content does not fit even then, and scrolls inside the wrapper.
						expect(hiddenByScroll).toBeGreaterThan(0);
					})
					.toPass();
			});

			await catalogTest.step(
				"Keeps a narrow table in the text column when the navigation is unpinned",
				async () => {
					await expect
						.soft(async () => {
							const box = await measure(sharedPage);
							expect(box).not.toBeNull();
							const { narrow, text } = box!;

							expect(narrow.left).toBeGreaterThanOrEqual(text.left - 1);
							expect(narrow.right).toBeLessThanOrEqual(text.right + 1);
						})
						.toPass();
				},
			);

			await catalogTest.step("Stays clear of the pinned navigation", async () => {
				await openWithLeftNavigation(sharedPage, true);

				await expect
					.soft(async () => {
						const box = await measure(sharedPage);
						expect(box).not.toBeNull();
						const { wide, sidebar, freeLeftSpace } = box!;

						expect(freeLeftSpace).toBe("");
						expect(sidebar.width).toBeGreaterThan(0);
						expect(wide.left).toBeGreaterThanOrEqual(sidebar.right - 1);
					})
					.toPass();
			});
		},
	);
});
