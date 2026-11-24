import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect } from "playwright/test";

// Without the article toolbar the scrollbar of a wide table sticks to the bottom of the window.
catalogTest.use({
	startUrl: "/wide-table/wide",
	dir: new URL(".", import.meta.url),
	isolated: true,
	isReadOnly: true,
});

const WINDOW_GAP = 4;

catalogTest("a wide table in read mode keeps its scrollbar at the bottom of the window", async ({ sharedPage }) => {
	await sharedPage.setViewportSize({ width: 1300, height: 900 });
	await sharedPage.reload();
	await expect(sharedPage.getByTestId("sticky-scrollbar").first()).toBeAttached({ timeout: 30_000 });

	await expect(async () => {
		const barBottom = await sharedPage.evaluate(
			() => document.querySelector("[data-testid=sticky-scrollbar]").getBoundingClientRect().bottom,
		);
		expect(barBottom).toBeCloseTo(900 - WINDOW_GAP, 0);
	}).toPass();
});
