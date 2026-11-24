import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const paragraphs = Array.from({ length: 80 }, (_, i) => `Paragraph ${i + 1}.`).join("\n\n");

catalogTest.use({
	startUrl: "/mobile-scroll/long",
	files: {
		"mobile-scroll": {
			"doc-root.yml": "title: Mobile Scroll\n",
			"long.md": `---\ntitle: Long\n---\n\n${paragraphs}`,
		},
	},
	sharedContextHasTouch: true,
});

catalogTest("a long article scrolls on a phone screen", async ({ basePage, sharedPage }) => {
	await sharedPage.setViewportSize({ width: 375, height: 812 });
	await basePage.waitForLoad();

	const scroller = sharedPage.getByTestId("article-scroll-container");
	await expect(sharedPage.getByText("Paragraph 80.")).not.toBeInViewport();

	await scroller.hover();
	await sharedPage.mouse.wheel(0, 600);

	await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});
