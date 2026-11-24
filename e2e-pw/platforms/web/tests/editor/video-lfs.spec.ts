import { expect, type Page } from "@playwright/test";
import { gitTest } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { VideoBlockPom } from "@web/pom/video-block.pom";
import type { FileTree } from "@web/utils";
import { MP4, MP4_FILE, transferFiles } from "@web/utils/videoFiles";
import { prepareLinkedCatalog } from "../features/git/catalog-setup";

const NO_LFS = "The video was saved without LFS and will load in full";

const test = gitTest.extend<{ catalogFiles: FileTree; editor: ArticleEditorPom }>({
	catalogFiles: [{}, { option: true }],

	editor: async ({ catalogPage, sharedPage, tempRepoName, catalogFiles }, use) => {
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: tempRepoName,
			files: {
				[tempRepoName]: {
					".doc-root.yaml": `title: ${tempRepoName}\nsyntax: xml\n`,
					"test.md": "---\ntitle: Untitled\n---\n\nText\n",
					...catalogFiles,
				},
			},
		});
		const editor = new ArticleEditorPom(catalogPage);
		await expect(editor.proseMirror).toBeVisible();
		await new VideoBlockPom(sharedPage).selectEmpty(editor);
		await use(editor);
	},
});

const chooseMp4 = (page: Page) =>
	new VideoBlockPom(page).chooseFile({ name: "clip.mp4", mimeType: "video/mp4", buffer: MP4 });

test.describe("Video outside LFS", () => {
	test("is saved and the author is told to turn LFS on, once for each batch", async ({ editor, sharedPage }) => {
		const alert = sharedPage.getByRole("alertdialog");

		await test.step("is saved and the author is told to turn LFS on", async () => {
			await chooseMp4(sharedPage);

			await expect(alert.getByText(NO_LFS, { exact: true })).toBeVisible();
			await expect(
				alert.getByText("Turn on “Store new attachments in LFS” in the catalog settings.", { exact: true }),
			).toBeVisible();
			await alert.getByRole("button", { name: "Okay", exact: true }).click();
			await expect(alert).toBeHidden();
			await editor.assertMarkdownContains('path="./test.mp4"');
		});

		await test.step("dropped with another is saved and the author is told once", async () => {
			await transferFiles(editor.proseMirror.getByText("After video", { exact: true }), "drop", [
				MP4_FILE,
				MP4_FILE,
			]);

			await expect(alert.getByText(NO_LFS, { exact: true })).toBeVisible();
			await editor.assertMarkdownContains(
				/<video path="\.\/test[^"]*\.mp4"[\s\S]*<video path="\.\/test[^"]*\.mp4"[\s\S]*<video path="\.\/test[^"]*\.mp4"/,
			);
			await expect(alert).toHaveCount(1);
			await alert.getByRole("button", { name: "Okay", exact: true }).click();
			await expect(alert).toHaveCount(0);
		});
	});
});

test.describe("Video under an LFS mask", () => {
	test.use({ catalogFiles: { ".gitattributes": "*.mp4 filter=lfs diff=lfs merge=lfs -text\n" } });

	test("is saved without a word about LFS", async ({ editor, sharedPage }) => {
		await chooseMp4(sharedPage);

		await editor.assertMarkdownContains('path="./test.mp4"');
		await expect(sharedPage.getByText(NO_LFS, { exact: true })).toHaveCount(0);
	});
});
