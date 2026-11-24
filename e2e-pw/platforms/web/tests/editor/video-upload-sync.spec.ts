import { expect } from "@playwright/test";
import { GIT_SYNC } from "@utils/budgets";
import { commitToRemote, getProject } from "@utils/gitlab";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { VideoBlockPom } from "@web/pom/video-block.pom";
import { expectWriteHeld, holdLargeWrite, releaseHeldWrite } from "@web/utils/heldWrite";
import { expectResourceSaveHeld, releaseResourceSaves, watchResourceSaves } from "@web/utils/resourceSaves";
import { LARGE_MP4, transferFiles } from "@web/utils/videoFiles";
import { fileExists, filesUnder, readFile } from "@web/utils/workspaceFiles";
import { ARTICLE, ARTICLE_CONTENT, ARTICLE_TEXT, prepareLinkedCatalog } from "../features/git/catalog-setup";

const test = gitTest.extend<{ editor: ArticleEditorPom; videoBlock: VideoBlockPom }>({
	editor: async ({ catalogPage, sharedPage, tempRepoName }, use) => {
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: tempRepoName });
		const editor = new ArticleEditorPom(catalogPage);
		await expect(editor.proseMirror).toBeVisible();
		await use(editor);
	},
	videoBlock: async ({ sharedPage }, use) => {
		await use(new VideoBlockPom(sharedPage));
	},
});

// The held write goes first: the watched saves are awaited, and a save stuck behind a held write never ends.
test.afterEach(async ({ sharedPage }) => {
	await releaseHeldWrite(sharedPage);
	await releaseResourceSaves(sharedPage);
});

const REMOTE_TEXT = "Text the sync brings";

/** A new version of the article on the remote, for the sync to bring into the editor. */
const changeArticleOnRemote = async (repoName: string) => {
	const project = await getProject(`${getTestRepoInfoFromEnv().tempGroup}/${repoName}`);
	const content = `${ARTICLE_CONTENT}\n${REMOTE_TEXT}\n`;
	await commitToRemote(
		project.id,
		[{ action: "update", filePath: `${ARTICLE}.md`, content }],
		"e2e: change the article",
	);
};

test("a sync that brings a new version of the article while a dropped file waits to be saved stops the save and says so", async ({
	editor,
	sharedPage,
	videoBlock,
	tempRepoName,
}) => {
	await changeArticleOnRemote(tempRepoName);
	await watchResourceSaves(sharedPage, { hold: true });

	await transferFiles(editor.body.getByText(ARTICLE_TEXT, { exact: true }), "drop", [LARGE_MP4]);
	await expect(videoBlock.uploading(LARGE_MP4.name)).toBeVisible();
	await expectResourceSaveHeld(sharedPage);
	await editor.forceSave();
	expect(
		await readFile(sharedPage, `${tempRepoName}/${ARTICLE}.md`),
		"the placeholder's save leaves the article as committed, so the sync pulls without a conflict",
	).toBe(ARTICLE_CONTENT);
	await sharedPage.getByRole("button", { name: "Synchronize" }).click();

	await expect(sharedPage.getByText("The video upload was stopped", { exact: true })).toBeVisible({
		timeout: GIT_SYNC,
	});
	await expect(editor.body.getByText(REMOTE_TEXT, { exact: true })).toBeVisible();
	await expect(videoBlock.uploading(LARGE_MP4.name)).toHaveCount(0);
	expect(await releaseResourceSaves(sharedPage)).toEqual(["AbortError"]);
	expect(await readFile(sharedPage, `${tempRepoName}/${ARTICLE}.md`)).not.toContain("<video");
});

// The write held halfway through the file: the article is not locked meanwhile, so the read after the sync replaces
// the document under the upload, as it does for a save that has not started.
test("a sync that brings a new version of the article while a dropped file is being written stops the write and says so", async ({
	editor,
	sharedPage,
	videoBlock,
	tempRepoName,
}) => {
	const articleFile = `${tempRepoName}/${ARTICLE}.md`;
	await changeArticleOnRemote(tempRepoName);
	await holdLargeWrite(sharedPage);
	await watchResourceSaves(sharedPage, { hold: false });

	await transferFiles(editor.body.getByText(ARTICLE_TEXT, { exact: true }), "drop", [LARGE_MP4]);
	await expect(videoBlock.uploading(LARGE_MP4.name)).toBeVisible();
	await expectWriteHeld(sharedPage);
	await editor.forceSave();
	expect(
		await readFile(sharedPage, articleFile),
		"the placeholder's save leaves the article as committed, so the sync pulls without a conflict",
	).toBe(ARTICLE_CONTENT);
	await sharedPage.getByRole("button", { name: "Synchronize" }).click();

	await expect(sharedPage.getByText("The video upload was stopped", { exact: true })).toBeVisible({
		timeout: GIT_SYNC,
	});
	await expect(sharedPage.getByText(new RegExp(`: ${LARGE_MP4.name}$`))).toBeVisible();
	await expect(editor.body.getByText(REMOTE_TEXT, { exact: true })).toBeVisible();
	await releaseHeldWrite(sharedPage);

	expect(await releaseResourceSaves(sharedPage)).toEqual(["AbortError"]);
	expect(await fileExists(sharedPage, `${tempRepoName}/${ARTICLE}.mp4`)).toBe(false);
	expect(await readFile(sharedPage, articleFile)).not.toContain(`${ARTICLE}.mp4`);
	await expect.poll(() => filesUnder(sharedPage, ".workspace/parts")).toEqual([]);
});
