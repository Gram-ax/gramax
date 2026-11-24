import { expect, type Page, type Route } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const VIDEO_URL = "https://www.youtube.com/watch?v=F4ryW8YBZco";
const EMBED_URL = "https://www.youtube.com/embed/F4ryW8YBZco";

// The page is the worker's: a route left on it would answer every later embed in the worker.
const withEmbedAnswered = async (page: Page, answer: (route: Route) => unknown, run: () => Promise<void>) => {
	await page.route(`${EMBED_URL}*`, answer);
	try {
		await run();
	} finally {
		await page.unroute(`${EMBED_URL}*`, answer);
	}
};

editorTest.describe("YouTube video", () => {
	editorTest("pasted link embeds the YouTube player", async ({ editor, catalogPage }) => {
		const page = catalogPage.raw;
		// The CI runner cannot reach youtube.com, so the embed answers with a stand-in player.
		const stub = (route: Route) =>
			route.fulfill({ contentType: "text/html", body: "<html><body>player stub</body></html>" });

		await withEmbedAnswered(page, stub, async () => {
			await editor.pasteText(VIDEO_URL);
			await editor.assertMarkdownContains(`path="${VIDEO_URL}"`);

			await expect(page.frameLocator(`iframe[src="${EMBED_URL}"]`).getByText("player stub")).toBeVisible();
			await expect(page.locator('[data-type="video"] .skeleton')).toHaveCount(0);
		});
	});

	editorTest("player gets its full size while still loading", async ({ editor, catalogPage }) => {
		const page = catalogPage.raw;
		// Never answered, so the player stays loading.
		const hold = () => {};

		await withEmbedAnswered(page, hold, async () => {
			await editor.pasteText(VIDEO_URL);

			const iframe = page.locator(`iframe[src="${EMBED_URL}"]`);
			await expect(iframe).toBeAttached({ timeout: 20_000 });
			await expect(page.locator('[data-type="video"] .skeleton')).toBeAttached();

			const box = await iframe.boundingBox();
			expect(box?.width).toBeGreaterThan(300);
			expect(box?.height).toBeGreaterThan(150);
		});
	});
});
