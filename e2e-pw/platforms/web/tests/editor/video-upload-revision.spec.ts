import { expect } from "@playwright/test";
import { GIT_SYNC } from "@utils/budgets";
import { commitToRemote, getProject } from "@utils/gitlab";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { VideoBlockPom } from "@web/pom/video-block.pom";
import { expectWriteHeld, holdLargeWrite, releaseHeldWrite } from "@web/utils/heldWrite";
import { releaseResourceSaves, watchResourceSaves } from "@web/utils/resourceSaves";
import { LARGE_MP4, transferFiles } from "@web/utils/videoFiles";
import { fileExists, filesUnder } from "@web/utils/workspaceFiles";
import { ARTICLE, ARTICLE_CONTENT, prepareLinkedCatalog } from "../features/git/catalog-setup";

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

test.afterEach(async ({ sharedPage }) => {
	await releaseHeldWrite(sharedPage);
	await releaseResourceSaves(sharedPage);
});

const OLD_TEXT = "Text of the older revision";
const NEW_TEXT = "Text of the newer revision";

const commitArticleText = async (repoName: string, text: string) => {
	const project = await getProject(`${getTestRepoInfoFromEnv().tempGroup}/${repoName}`);
	await commitToRemote(
		project.id,
		[{ action: "update", filePath: `${ARTICLE}.md`, content: `${ARTICLE_CONTENT}\n${text}\n` }],
		`e2e: ${text}`,
	);
};

test("a revision opened while a dropped file is written stops the save and says so, and the article comes back without the upload", async ({
	editor,
	sharedPage,
	videoBlock,
	tempRepoName,
}) => {
	test.setTimeout(GIT_SYNC + 120_000);
	await commitArticleText(tempRepoName, OLD_TEXT);
	await commitArticleText(tempRepoName, NEW_TEXT);
	await sharedPage.getByRole("button", { name: "Synchronize" }).click();
	const prose = editor.proseMirror;
	await expect(prose.getByText(NEW_TEXT, { exact: true })).toBeVisible({ timeout: GIT_SYNC });

	await holdLargeWrite(sharedPage);
	await watchResourceSaves(sharedPage, { hold: false });
	await transferFiles(prose.getByText(NEW_TEXT, { exact: true }), "drop", [LARGE_MP4]);
	await expect(videoBlock.uploading(LARGE_MP4.name)).toBeVisible();
	await expectWriteHeld(sharedPage);

	await sharedPage.getByTestId("tb-history").click();
	const revisions = sharedPage.getByRole("dialog", { name: "History" }).getByRole("listbox").getByRole("button");
	await expect(revisions.nth(1)).toBeVisible({ timeout: 60_000 });
	await revisions.nth(1).click();

	await expect(sharedPage.getByText("The video upload was stopped", { exact: true })).toBeVisible();
	await expect(
		sharedPage.getByText(`A revision was opened while the video was uploading. Add it again: ${LARGE_MP4.name}`, {
			exact: true,
		}),
	).toBeVisible();
	await expect(sharedPage).toHaveURL(/:commit-[0-9a-f]+/);
	await expect(sharedPage.getByRole("main").getByRole("textbox")).toHaveAttribute("contenteditable", "false");
	await releaseHeldWrite(sharedPage);
	expect(await releaseResourceSaves(sharedPage)).toEqual(["AbortError"]);

	await revisions.nth(0).click();
	await expect(prose).toHaveAttribute("contenteditable", "true");
	await expect(prose.getByText(NEW_TEXT, { exact: true })).toBeVisible();
	await expect(videoBlock.uploading(LARGE_MP4.name)).toHaveCount(0);
	expect(await fileExists(sharedPage, `${tempRepoName}/${ARTICLE}.mp4`)).toBe(false);
	await expect.poll(() => filesUnder(sharedPage, ".workspace/parts")).toEqual([]);
});
