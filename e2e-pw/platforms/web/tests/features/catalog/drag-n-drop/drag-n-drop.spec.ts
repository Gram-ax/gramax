import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/test-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const navItemChevron = (page: Page, title: string): Locator =>
	navItem(page, title).getByRole("button", { name: /^(Expand|Collapse)$/ });

const expandItem = async (page: Page, title: string, childTitle: string) => {
	const chevron = navItemChevron(page, title);
	await expect(chevron).toBeVisible();
	await chevron.click();
	await expect(chevron.locator("svg")).toHaveClass(/rotate-90/);
	await navItem(page, childTitle).click({ trial: true });
};

// Reveal a row by toggling its parent section's chevron until the row appears.
// Robust against the parent being already expanded (or auto-expanded after a drop).
const reveal = async (page: Page, parentTitle: string, childTitle: string) => {
	const child = navItem(page, childTitle);
	if (!(await child.isVisible().catch(() => false))) {
		await navItemChevron(page, parentTitle).click();
	}
	await expect(child).toBeVisible();
	await child.click({ trial: true });
};

// While a row is the active "into" drop target, dnd-kit highlights it with the
// bg-secondary-bg-hover class. We use that as the public signal that releasing
// now will nest the dragged item into this row.
const isDropHighlighted = (item: Locator): Promise<boolean> =>
	item.evaluate((row) => row.classList.contains("bg-secondary-bg-hover"));

/**
 * The navigation tree uses @dnd-kit. The drop mode (into / after) flips within a
 * narrow (~4px) band over a row, so dropping at a fixed coordinate is flaky.
 * Instead we press on the source, move down the target row 1px at a time, and
 * release only once the target row shows the "into" highlight. This keeps the
 * gesture deterministic regardless of sub-pixel layout and relies only on
 * observable DOM — no app internals.
 *
 * Dropping "into" the parent of a row inserts the dragged item as the parent's
 * first child, i.e. before that row (order 0.5); dropping "into" a section nests
 * the dragged item inside it.
 */
const dragInto = async (page: Page, _basePage: unknown, source: Locator, target: Locator) => {
	const sBox = (await source.boundingBox())!;
	const sx = sBox.x + sBox.width / 2;
	const sy = sBox.y + sBox.height / 2;

	await page.mouse.move(sx, sy);
	await page.mouse.down();
	// cross the PointerSensor activation distance (8px) to start dragging
	await page.mouse.move(sx, sy + 12, { steps: 4 });
	await expect(source).toHaveAttribute("aria-pressed", "true");

	const tBox = (await target.boundingBox())!;
	const tx = tBox.x + 50;
	let highlighted = false;
	for (let y = tBox.y - 4; y <= tBox.y + tBox.height + 4 && !highlighted; y += 1) {
		await page.mouse.move(tx, y, { steps: 1 });
		// Wait for the render caused by this pointermove, not for an arbitrary wall-clock delay.
		await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
		highlighted = await isDropHighlighted(target);
	}
	expect(highlighted, "expected the target row to become the 'into' drop target").toBe(true);

	await page.mouse.up();
};

const orderOf = async (
	page: Page,
	catalogPage: { currentArticleProps: () => Promise<{ order?: number; title?: string }> },
	title: string,
) => {
	await navItem(page, title).click();
	return (await catalogPage.currentArticleProps()).order;
};

catalogTest.describe("Drag and drop in the navigation tree", () => {
	catalogTest("reorders a section before its sibling", async ({ basePage, catalogPage, sharedPage }) => {
		const page = sharedPage;
		await expandItem(page, "Раздел 2 уровня", "Второй раздел 3 уровня");

		// dropping "Второй раздел" (order 2) onto its parent makes it the first
		// child — i.e. before "Первый раздел" (order 1) → order 0.5
		await expect(navItem(page, "Второй раздел 3 уровня")).toBeVisible();
		await dragInto(page, basePage, navItem(page, "Второй раздел 3 уровня"), navItem(page, "Раздел 2 уровня"));

		expect(await orderOf(page, catalogPage, "Второй раздел 3 уровня")).toBe(0.5);
	});

	catalogTest("nests an article into a sibling section", async ({ basePage, catalogPage, sharedPage }) => {
		const page = sharedPage;
		await expandItem(page, "Раздел 2 уровня", "Второй раздел 3 уровня");
		await reveal(page, "Первый раздел 3 уровня", "Статья 2 уровня");

		await dragInto(page, basePage, navItem(page, "Статья 2 уровня"), navItem(page, "Второй раздел 3 уровня"));

		// the article now lives inside "Второй раздел"; reveal it (drop may auto-expand)
		await reveal(page, "Второй раздел 3 уровня", "Статья 2 уровня");

		// it became the first child of "Второй раздел" (before its existing child) → order 0.5
		expect(await orderOf(page, catalogPage, "Статья 2 уровня")).toBe(0.5);
	});

	catalogTest("reorders a root section before its sibling", async ({ basePage, catalogPage, sharedPage }) => {
		const page = sharedPage;

		// "git" (root, order 2) dropped onto "catalog" (root, order 1) lands before it
		await expect(navItem(page, "git")).toBeVisible();
		await dragInto(page, basePage, navItem(page, "git"), navItem(page, "catalog"));

		expect(await orderOf(page, catalogPage, "git")).toBe(0.5);
	});
});
