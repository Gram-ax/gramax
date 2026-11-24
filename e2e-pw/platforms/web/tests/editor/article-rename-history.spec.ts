import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Article rename – browser history", () => {
	editorTest.use({ firstEnter: false });

	editorTest(
		"renaming a new article replaces its history entry instead of adding a new one",
		async ({ editor, sharedPage, basePage }) => {
			expect(basePage.url).toContain("untitled");

			const historyLengthBefore = await sharedPage.evaluate(() => window.history.length);

			await editor.type("Renamed Article");
			await editor.press("End ArrowDown");

			await expect(sharedPage).toHaveURL(/renamed-article/);

			await editorTest.step(
				"URL is updated synchronously after title blur without an intermediate untitled entry",
				async () => {
					const historyLengthAfter = await sharedPage.evaluate(() => window.history.length);
					expect.soft(historyLengthAfter).toBe(historyLengthBefore);
					expect.soft(basePage.url).toContain("renamed-article");
					expect.soft(basePage.url).not.toContain("untitled");
				},
			);

			await editorTest.step("going back skips the untitled entry", async () => {
				await sharedPage.goBack();

				expect(basePage.url).not.toContain("untitled");
				expect(basePage.url).not.toContain("renamed-article");
			});
		},
	);
});
