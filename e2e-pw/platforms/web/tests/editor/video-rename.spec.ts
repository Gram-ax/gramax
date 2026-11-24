import { expect, type Page } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { VideoBlockPom } from "@web/pom/video-block.pom";
import { expectWriteHeld, holdLargeWrite, releaseHeldWrite } from "@web/utils/heldWrite";
import { LARGE_MP4, TEN_SECONDS, type TransferredFile, transferFiles } from "@web/utils/videoFiles";
import { fileExists } from "@web/utils/workspaceFiles";

catalogTest.use({
	startUrl: "/video-rename/start",
	files: {
		"video-rename": {
			"doc-root.yml": "title: Video rename\nsyntax: xml\n",
			"start.md": "---\ntitle: Start\n---\n\nstub",
		},
	},
});

const SMALL_WEBM: TransferredFile = { name: "small.webm", type: "video/webm", bytes: TEN_SECONDS };

catalogTest.afterEach(async ({ sharedPage }) => {
	await releaseHeldWrite(sharedPage);
	await releaseRead(sharedPage);
});

catalogTest(
	"the files of a batch dropped into a new article go on into it after its title renames it",
	async ({ catalogPage, sharedPage }) => {
		const editor = new ArticleEditorPom(catalogPage);
		const videoBlock = new VideoBlockPom(sharedPage);
		await catalogPage.createRootArticle();
		await holdLargeWrite(sharedPage);

		await transferFiles(editor.title, "drop", [LARGE_MP4, SMALL_WEBM]);
		await expect(videoBlock.uploading(LARGE_MP4.name)).toBeVisible();
		await expectWriteHeld(sharedPage);
		await editor.title.click();
		await sharedPage.keyboard.type("Clip");
		await sharedPage.keyboard.press("Enter");
		await expect(sharedPage).toHaveURL(/\/clip$/);
		await releaseHeldWrite(sharedPage);

		await editor.assertMarkdownContains(/<video path="\.\/untitled\.mp4"[\s\S]*<video path="\.\/clip\.webm"/);
		await expect(sharedPage.getByRole("alertdialog")).toHaveCount(0);
		expect(await fileExists(sharedPage, "video-rename/clip.webm")).toBe(true);
	},
);

type PageWithHeldRead = { heldRead?: { reached: boolean; release: () => void } };

/**
 * Holds the next read of a whole file into memory until `releaseRead`: a large file takes seconds there. A probe reads
 * slices, which are not files, and goes on.
 */
const holdRead = (page: Page) =>
	page.evaluate(() => {
		const read = Blob.prototype.arrayBuffer;
		let resume: () => void;
		const resumed = new Promise<void>((resolve) => (resume = resolve));
		const held = { reached: false, release: () => resume() };
		Blob.prototype.arrayBuffer = function (this: Blob) {
			if (!(this instanceof File)) return read.call(this);
			Blob.prototype.arrayBuffer = read;
			held.reached = true;
			return resumed.then(() => read.call(this));
		};
		(window as PageWithHeldRead).heldRead = held;
	});

const releaseRead = (page: Page) => page.evaluate(() => (window as PageWithHeldRead).heldRead?.release());

catalogTest(
	"a file read while its new article's title renames it is saved under the new name",
	async ({ catalogPage, sharedPage }) => {
		const editor = new ArticleEditorPom(catalogPage);
		const videoBlock = new VideoBlockPom(sharedPage);
		await catalogPage.createRootArticle();
		await holdRead(sharedPage);

		await transferFiles(editor.title, "drop", [SMALL_WEBM]);
		await expect(videoBlock.uploading(SMALL_WEBM.name)).toBeVisible();
		await expect.poll(() => sharedPage.evaluate(() => (window as PageWithHeldRead).heldRead?.reached)).toBe(true);
		await editor.title.click();
		await sharedPage.keyboard.type("Clip");
		await sharedPage.keyboard.press("Enter");
		await expect(sharedPage).toHaveURL(/\/clip$/);
		await releaseRead(sharedPage);

		await editor.assertMarkdownContains('<video path="./clip.webm"');
		await expect(sharedPage.getByRole("alertdialog")).toHaveCount(0);
		expect(await fileExists(sharedPage, "video-rename/clip.webm")).toBe(true);
	},
);
