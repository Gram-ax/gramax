import { expect, type Locator, type Page } from "@playwright/test";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/test-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const isDropHighlighted = (item: Locator): Promise<boolean> =>
	item.evaluate((row) => row.classList.contains("bg-secondary-bg-hover"));

const collapseNavigation = async (page: Page) => {
	await page.evaluate(() => localStorage.setItem("SidebarsIsPin", "false"));
	await page.reload();
	await expect(page.locator("html")).toHaveAttribute("data-left-sidebar-pinned", "false");
};

const leftEdgeOf = (row: Locator) => row.evaluate((el) => Math.round(el.getBoundingClientRect().left));

const openFloatingNavigation = async (page: Page) => {
	await page.mouse.move(2, 300);
	const row = navItem(page, "catalog");
	await expect(row).toBeInViewport();
	// The panel slides in; a press taken mid-slide misses the row.
	let previous = Number.NaN;
	await expect
		.poll(async () => {
			const current = await leftEdgeOf(row);
			const settled = current === previous;
			previous = current;
			return settled;
		})
		.toBe(true);
};

catalogTest.describe("Drag and drop in the collapsed navigation", () => {
	catalogTest(
		"the floating panel stays open while a row is dragged and takes the drop",
		async ({ catalogPage, sharedPage: page }) => {
			await collapseNavigation(page);
			await openFloatingNavigation(page);

			const source = navItem(page, "git");
			const target = navItem(page, "catalog");
			const sBox = (await source.boundingBox())!;
			await page.mouse.move(sBox.x + 30, sBox.y + sBox.height / 2, { steps: 4 });
			await page.mouse.down();
			await page.mouse.move(sBox.x + 30, sBox.y + sBox.height / 2 - 12, { steps: 4 });
			await expect(source).toHaveAttribute("aria-pressed", "true");

			// A person drags for longer than the panel's 300 ms close delay, moving all the while.
			for (let step = 0; step < 12; step++) {
				await page.mouse.move(sBox.x + 30, sBox.y + sBox.height / 2 - 12 - step, { steps: 1 });
				// biome-ignore lint/plugin: the elapsed time is the condition under test — the panel's close delay
				await page.waitForTimeout(50);
			}
			await expect(target).toBeInViewport();

			const tBox = (await target.boundingBox())!;
			let highlighted = false;
			for (let y = tBox.y - 4; y <= tBox.y + tBox.height + 4 && !highlighted; y += 1) {
				await page.mouse.move(tBox.x + 50, y, { steps: 1 });
				await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
				highlighted = await isDropHighlighted(target);
			}
			expect(highlighted, "expected the target row to become the 'into' drop target").toBe(true);
			await page.mouse.up();

			await navItem(page, "git").click();
			expect((await catalogPage.currentArticleProps()).order).toBe(0.5);
		},
	);
});
