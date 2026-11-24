import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// gh#1020: on a wide window the right navigation is expanded, and the article scrollbar sits under its
// column at the right edge. The scrollbar has to stay grabbable there, so the point on it must hit the
// article scroller itself: a press lands on whatever `elementFromPoint` returns, and a pointer target over
// the scrollbar swallows the grab. On a narrow window the column is collapsed and nothing lies over it.
// The drag itself is not asserted: headless Chromium does not scroll on scrollbar input at all.

const LONG_BODY = Array.from({ length: 150 }, (_, i) => `paragraph number ${i}`).join("\n\n");

catalogTest.use({
	startUrl: "/scrollbar-grab/long",
	files: {
		"scrollbar-grab": {
			"doc-root.yml": "title: Scrollbar Grab\n",
			"long.md": `---\ntitle: Long\n---\n\n${LONG_BODY}`,
		},
	},
});

catalogTest("nothing covers the article scrollbar on a wide window", async ({ basePage, sharedPage }) => {
	await sharedPage.setViewportSize({ width: 1600, height: 900 });
	await basePage.waitForLoad();

	const container = sharedPage.getByTestId("article-scroll-container");
	await expect(container).toBeVisible();
	// The case needs the expanded right navigation: the collapsed one leaves the scrollbar free anyway.
	await expect(sharedPage.locator(".article-right-sidebar")).toBeVisible();

	const bar = await container.evaluate((el: HTMLElement) => {
		const rect = el.getBoundingClientRect();
		const width = el.offsetWidth - el.clientWidth;
		return { x: rect.right - width / 2, top: rect.top, width, overflow: el.scrollHeight - el.clientHeight };
	});
	expect(bar.width).toBeGreaterThan(0);
	expect(bar.overflow).toBeGreaterThan(0);

	// The thumb starts at the top of the track: a point a little below the top grabs it.
	const grabY = bar.top + 20;
	const hit = await sharedPage.evaluate(
		({ x, y }) => {
			const el = document.elementFromPoint(x, y);
			return el?.getAttribute("data-testid") ?? el?.className?.toString() ?? null;
		},
		{ x: bar.x, y: grabY },
	);
	expect(hit).toBe("article-scroll-container");
});
