import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

/**
 * A comment in the source of an article is for its authors: every save keeps it, the editor marks
 * where it stands, and nothing of it reaches a reader.
 */
editorTest.describe("Comments in the article source", () => {
	editorTest("an edit next to a comment keeps it as it was", async ({ editor }) => {
		await editor.setMarkdown(md`
			Цена без НДС <!-- уточнить у бухгалтерии --> и меняется раз в квартал(*)

			<!-- дописать про лимиты -->

			Второй абзац.
		`);
		await editor.type(".");
		await editor.assertMarkdown(md`
			Цена без НДС <!-- уточнить у бухгалтерии --> и меняется раз в квартал.

			<!-- дописать про лимиты -->

			Второй абзац.
		`);
	});

	editorTest(
		"the editor marks where a comment stands and shows its words on hover",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown(md`
			Текст <!-- строчный --> дальше.

			<!-- дописать про лимиты -->
		`);

			const article = sharedPage.getByTestId("article-editor");
			const marks = article.locator('[data-qa="qa-source-comment"]');
			await expect(marks).toHaveCount(2);
			await expect(article.getByText("дописать про лимиты")).toHaveCount(0);

			await marks.nth(1).hover();
			await expect(
				sharedPage.locator("[data-radix-popper-content-wrapper]").getByText("дописать про лимиты").first(),
			).toBeVisible();
		},
	);

	editorTest("Ctrl+/ in the source editor comments the line out", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			Первый абзац.

			Скрыть этот абзац.
		`);
		const articleUrl = sharedPage.url().split("?")[0];
		await sharedPage.goto(`${articleUrl}?mode=markdown`);

		const source = sharedPage.locator("div.view-lines.monaco-mouse-cursor-text").last();
		await source.getByText("Скрыть этот абзац.").click();
		// The browser of the suite reports a Windows user agent, so Monaco takes Ctrl for its command key.
		await sharedPage.keyboard.press("Control+Slash");

		await editor.assertMarkdown(md`
			Первый абзац.

			<!-- Скрыть этот абзац. -->
		`);

		// `mode=markdown` sticks to every link inside the catalog; the next test starts outside it.
		await sharedPage.goto(articleUrl);
	});
});
