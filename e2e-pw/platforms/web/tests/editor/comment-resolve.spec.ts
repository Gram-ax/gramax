import { type Dialog, expect, type Page } from "@playwright/test";
import { md } from "@utils/utils";
import { gitTest } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { prepareLinkedCatalog } from "../features/git/catalog-setup";

const ARTICLE_TEXT = "Text with a comment.";
const COMMENT_MARKUP = `<comment id="1">${ARTICLE_TEXT}</comment>`;
const COMMENT_TEXT = "Please clarify this sentence.";
const ANSWER_TEXT = "Added a concrete example.";

const test = gitTest.extend<{ editor: ArticleEditorPom }>({
	editor: async ({ catalogPage, sharedPage, tempRepoName }, use) => {
		const catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: {
				[catalogName]: {
					".doc-root.yaml": `title: ${catalogName}\nsyntax: xml\n`,
					"test.comments.yaml": md`
				'1':
				  comment:
				    user:
				      mail: author@example.com
				      name: Comment Author
				    dateTime: 2026-09-14T10:00:00.000Z
				    content: ${COMMENT_TEXT}
				  answers:
				    - user:
				        mail: reviewer@example.com
				        name: Comment Reviewer
				      dateTime: 2026-09-15T10:00:00.000Z
				      content: ${ANSWER_TEXT}
			`,
					"test.md": `---\ntitle: Untitled\n---\n\n[comment:1]${ARTICLE_TEXT}[/comment]`,
				},
			},
		});

		const editor = new ArticleEditorPom(catalogPage);
		await expect(editor.proseMirror).toBeVisible();
		await use(editor);
	},
});

const openReviewPanel = async (page: Page) => {
	const panel = page.getByRole("dialog").filter({ has: page.getByText("Comments", { exact: true }) });
	if (!(await panel.isVisible())) await page.getByRole("button", { name: "Comments review" }).click();
	await expect(panel).toBeVisible();
	return panel;
};

const articleCommentCounter = (page: Page) =>
	page.getByRole("button", { name: "Untitled", exact: true }).getByText("1", { exact: true });

// One repository behind both cases: the restored thread of the first is what the reload reads back.
test("resolves, undoes and redoes a complete comment thread, and the restored thread survives a reload", async ({
	editor,
	sharedPage,
}) => {
	const dialogs: string[] = [];
	const dismissDialog = (dialog: Dialog) => {
		dialogs.push(dialog.message());
		void dialog.dismiss();
	};
	sharedPage.on("dialog", dismissDialog);
	const comment = sharedPage.getByRole("dialog", { name: "Comment", exact: true });

	try {
		await test.step("resolves, undoes and redoes a complete comment thread without a dialog", async () => {
			await expect(articleCommentCounter(sharedPage)).toBeVisible();

			await sharedPage.getByText(ARTICLE_TEXT, { exact: true }).click();
			await expect(comment.getByText(COMMENT_TEXT)).toBeVisible();
			await expect(comment.getByText(ANSWER_TEXT)).toBeVisible();

			await comment.getByRole("button", { name: "Delete as resolved" }).click();

			expect.soft(dialogs).toEqual([]);
			await expect(comment).toBeHidden();
			await expect(editor.proseMirror).toBeFocused();
			await editor.assertMarkdown(ARTICLE_TEXT);
			await expect.soft(articleCommentCounter(sharedPage)).toBeHidden();

			await sharedPage.keyboard.type(" Appended text.");
			await editor.assertMarkdown(`${ARTICLE_TEXT} Appended text.`);

			await sharedPage.keyboard.press("ControlOrMeta+Z");
			await editor.assertMarkdown(ARTICLE_TEXT);

			await sharedPage.keyboard.press("ControlOrMeta+Z");
			await editor.assertMarkdown(COMMENT_MARKUP);

			await sharedPage.getByText(ARTICLE_TEXT, { exact: true }).click();
			await expect(comment.getByText(COMMENT_TEXT)).toBeVisible();
			await expect(comment.getByText(ANSWER_TEXT)).toBeVisible();

			await sharedPage.keyboard.press("ControlOrMeta+Shift+Z");
			await editor.assertMarkdown(ARTICLE_TEXT);
		});

		await test.step("persists the restored comment thread after reload", async () => {
			// The review panel floats over the article and may cover the comment, so it opens after the comment is resolved.
			const reviewPanel = await openReviewPanel(sharedPage);
			await expect.soft(reviewPanel.getByText(COMMENT_TEXT)).toBeHidden();

			await editor.focus();
			await sharedPage.keyboard.press("ControlOrMeta+Z");
			await editor.assertMarkdown(COMMENT_MARKUP);

			await sharedPage.reload({ waitUntil: "domcontentloaded" });

			await expect(editor.proseMirror).toBeVisible();
			const restoredReviewPanel = await openReviewPanel(sharedPage);
			await expect.soft(restoredReviewPanel.getByText(COMMENT_TEXT)).toBeVisible();
			await expect.soft(articleCommentCounter(sharedPage)).toBeVisible();

			await sharedPage.getByText(ARTICLE_TEXT, { exact: true }).click();
			await expect.soft(comment.getByText(COMMENT_TEXT)).toBeVisible();
			await expect.soft(comment.getByText(ANSWER_TEXT)).toBeVisible();
		});
	} finally {
		sharedPage.off("dialog", dismissDialog);
	}
});
