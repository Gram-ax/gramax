import { expect, type Locator, type Page } from "@playwright/test";
import { navItem } from "@utils/catalogTree";
import { readVideo } from "@utils/videoPlayer";
import { videoTest } from "@web/fixtures/video.fixture";
import type { VideoBlockPom } from "@web/pom/video-block.pom";
import { expectWriteHeld, holdLargeWrite, releaseHeldWrite } from "@web/utils/heldWrite";
import { releaseResourceSaves, watchResourceSaves } from "@web/utils/resourceSaves";
import { LARGE_MP4, TEN_SECONDS, type TransferredFile, transferFiles, writeLargeMp4 } from "@web/utils/videoFiles";
import { fileExists, filesUnder, readBytes, readFile } from "@web/utils/workspaceFiles";

videoTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"clip.webm": Array.from(TEN_SECONDS),
			"other.md": "---\ntitle: Other\n---\n\nOther text\n",
		},
	},
});

const SMALL_WEBM: TransferredFile = { name: "small.webm", type: "video/webm", bytes: TEN_SECONDS };

const dropFiles = (target: Locator, files: TransferredFile[]) => transferFiles(target, "drop", files);

const sortedFilesUnder = async (page: Page, dir: string) => (await filesUnder(page, dir)).sort();

/**
 * Starts the save of the large MP4 with `start` and cancels it while it is written, then lets the write take
 * the cancel. Meanwhile the file is a part of the workspace, not a file of the article's catalog.
 */
const cancelMidway = async (
	page: Page,
	videoBlock: VideoBlockPom,
	start: () => Promise<unknown>,
	cancel: () => Promise<void>,
) => {
	const catalogFiles = await sortedFilesUnder(page, "editor");
	await start();
	const uploading = videoBlock.uploading(LARGE_MP4.name);
	await expect(uploading).toBeVisible();
	await expectWriteHeld(page);
	expect(await filesUnder(page, ".workspace/parts")).toHaveLength(1);
	expect(await sortedFilesUnder(page, "editor")).toEqual(catalogFiles);
	await cancel();
	await releaseHeldWrite(page);
	await expect(uploading).toHaveCount(0);
};

/** Nothing of the large MP4 is left on disk: neither the file nor a part of it. */
const expectNoLargeFile = async (page: Page) => {
	await expect.poll(() => fileExists(page, "editor/untitled.mp4")).toBe(false);
	await expect.poll(() => filesUnder(page, ".workspace/parts")).toEqual([]);
};

videoTest.afterEach(async ({ sharedPage }) => {
	await releaseHeldWrite(sharedPage);
	await releaseResourceSaves(sharedPage);
});

videoTest.describe("Video upload cancel", () => {
	videoTest(
		"a file chosen for a block with a file and cancelled leaves the block and its file as they were",
		async ({ editor, sharedPage, videoBlock }, testInfo) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\n(*)After video');
			await editor.press("ArrowUp");
			await holdLargeWrite(sharedPage);

			const path = testInfo.outputPath(LARGE_MP4.name);
			writeLargeMp4(path);
			await cancelMidway(
				sharedPage,
				videoBlock,
				() => videoBlock.chooseFile(path),
				() => videoBlock.cancelUploadButton(LARGE_MP4.name).click(),
			);

			await editor.assertMarkdown('<video path="./clip.webm" />\n\nAfter video');
			await expect.poll(() => readVideo(videoBlock.player("clip.webm"), (video) => video.duration)).toBe(10);
			expect(await readBytes(sharedPage, "editor/clip.webm")).toEqual(TEN_SECONDS);
			await expectNoLargeFile(sharedPage);
		},
	);

	videoTest(
		"of two dropped files, the one cancelled goes away and the other is saved and plays",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown("Before\n\nAfter(*)");
			await holdLargeWrite(sharedPage);

			await cancelMidway(
				sharedPage,
				videoBlock,
				() => dropFiles(sharedPage.getByText("After", { exact: true }), [LARGE_MP4, SMALL_WEBM]),
				() => videoBlock.cancelUploadButton(LARGE_MP4.name).click(),
			);

			await editor.assertMarkdownContains('Before\n\nAfter\n\n<video path="./untitled.webm"');
			await expectNoLargeFile(sharedPage);
			expect(await readBytes(sharedPage, "editor/untitled.webm")).toEqual(TEN_SECONDS);
			const player = videoBlock.player("untitled.webm");
			await expect.poll(() => readVideo(player, (element) => element.readyState >= 2)).toBe(true);
			await readVideo(player, (element) => element.play());
			await expect
				.poll(() => readVideo(player, (element) => !element.paused && element.currentTime > 0.2))
				.toBe(true);
		},
	);

	videoTest(
		"a large file cancelled while it is written leaves nothing behind, and an undo brings nothing back",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown("Before\n\nAfter(*)");
			await holdLargeWrite(sharedPage);

			await videoTest.step(
				"a large file cancelled while it is written leaves neither its block nor a file",
				async () => {
					await cancelMidway(
						sharedPage,
						videoBlock,
						() => dropFiles(sharedPage.getByText("After", { exact: true }), [LARGE_MP4]),
						() => videoBlock.cancelUploadButton(LARGE_MP4.name).click(),
					);
					await editor.assertMarkdown("Before\n\nAfter");
					await expectNoLargeFile(sharedPage);
					await expect.soft(sharedPage.getByRole("alertdialog")).toHaveCount(0);
					await expect
						.soft(sharedPage.getByText("Failed to insert the file", { exact: true }))
						.toHaveCount(0);
				},
			);

			await videoTest.step("an undo after a cancel brings nothing back", async () => {
				await sharedPage.getByText("After", { exact: true }).click();
				await editor.press("ControlOrMeta+z");

				await editor.assertMarkdown("Before\n\nAfter");
				await expect.soft(videoBlock.emptyBlock).toHaveCount(0);
				await expect.soft(sharedPage.getByRole("figure")).toHaveCount(0);
			});
		},
	);

	// Tab in the article's text makes a list, so the button is reached from the block's caption that follows it.
	videoTest(
		"the Cancel button is in the Tab order and is pressed from the keyboard",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown("Before\n\nAfter(*)");
			await holdLargeWrite(sharedPage);

			await cancelMidway(
				sharedPage,
				videoBlock,
				() => dropFiles(sharedPage.getByText("After", { exact: true }), [LARGE_MP4]),
				async () => {
					await sharedPage.getByPlaceholder("Caption", { exact: true }).focus();
					await sharedPage.keyboard.press("Shift+Tab");
					await expect(videoBlock.cancelUploadButton(LARGE_MP4.name)).toBeFocused();
					await sharedPage.keyboard.press("Enter");
				},
			);

			await editor.assertMarkdown("Before\n\nAfter");
			await expectNoLargeFile(sharedPage);
		},
	);
});

videoTest.describe("Video upload left behind", () => {
	videoTest(
		"an author who goes to another article while a dropped file is written stops its save: no block, no file",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown("Before\n\nAfter(*)");
			await holdLargeWrite(sharedPage);
			await watchResourceSaves(sharedPage, { hold: false });

			await dropFiles(sharedPage.getByText("After", { exact: true }), [LARGE_MP4]);
			await expect(videoBlock.uploading(LARGE_MP4.name)).toBeVisible();
			await expectWriteHeld(sharedPage);
			await navItem(sharedPage, "Other").click();
			await expect(sharedPage.getByText("Other text", { exact: true })).toBeVisible();
			await releaseHeldWrite(sharedPage);

			expect(await releaseResourceSaves(sharedPage)).toEqual(["AbortError"]);
			expect(await readFile(sharedPage, "editor/untitled.md")).not.toContain("<video");
			await expectNoLargeFile(sharedPage);
		},
	);
});

videoTest.describe("Video block taken away while its file is written", () => {
	/** Lets the held write go on and waits for its save to end, then for its file to go. */
	const expectWrittenFileGone = async (page: Page) => {
		await releaseHeldWrite(page);
		expect(await releaseResourceSaves(page)).toHaveLength(1);
		await expectNoLargeFile(page);
	};

	videoTest(
		"an undo takes a dropped video's block away for good, and its file",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown("Before\n\nAfter(*)");
			await holdLargeWrite(sharedPage);
			await watchResourceSaves(sharedPage, { hold: false });
			await dropFiles(sharedPage.getByText("After", { exact: true }), [LARGE_MP4]);
			await expect(videoBlock.uploading(LARGE_MP4.name)).toBeVisible();
			await expectWriteHeld(sharedPage);

			await sharedPage.getByText("After", { exact: true }).click();
			await editor.press("ControlOrMeta+z");
			await expect(videoBlock.uploading(LARGE_MP4.name)).toHaveCount(0);

			await expectWrittenFileGone(sharedPage);
			await editor.assertMarkdown("Before\n\nAfter");
		},
	);

	videoTest(
		"an undo of the first of two dropped files stops its save and names the file left out",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown("Before\n\nAfter(*)");
			await holdLargeWrite(sharedPage);
			await watchResourceSaves(sharedPage, { hold: false });
			await dropFiles(sharedPage.getByText("After", { exact: true }), [LARGE_MP4, SMALL_WEBM]);
			await expect(videoBlock.uploading(LARGE_MP4.name)).toBeVisible();
			await expectWriteHeld(sharedPage);

			await sharedPage.getByText("After", { exact: true }).click();
			await editor.press("ControlOrMeta+z");
			await expect(videoBlock.uploading(LARGE_MP4.name)).toHaveCount(0);
			await releaseHeldWrite(sharedPage);

			expect(await releaseResourceSaves(sharedPage)).toEqual(["AbortError"]);
			await expect(sharedPage.getByText("The video was not added", { exact: true })).toBeVisible();
			await expect(sharedPage.getByText(new RegExp(`: ${SMALL_WEBM.name}$`))).toBeVisible();
			await expectNoLargeFile(sharedPage);
			await editor.assertMarkdown("Before\n\nAfter");
		},
	);

	videoTest(
		"a pasted video's block deleted is not brought back, and its file goes",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown("Before(*)\n\nAfter");
			await holdLargeWrite(sharedPage);
			await watchResourceSaves(sharedPage, { hold: false });
			await transferFiles(editor.proseMirror, "paste", [LARGE_MP4]);
			await expect(videoBlock.uploading(LARGE_MP4.name)).toBeVisible();
			await expectWriteHeld(sharedPage);

			await sharedPage.getByText("After", { exact: true }).click();
			await editor.press("Home ArrowUp Delete");
			await expect(videoBlock.uploading(LARGE_MP4.name)).toHaveCount(0);

			await expectWrittenFileGone(sharedPage);
			await editor.assertMarkdown("Before\n\nAfter");
		},
	);

	videoTest(
		"a block deleted while a file chosen for it is written takes the file away",
		async ({ editor, sharedPage, videoBlock }, testInfo) => {
			const path = testInfo.outputPath(LARGE_MP4.name);
			writeLargeMp4(path);
			await videoBlock.selectEmpty(editor);
			await holdLargeWrite(sharedPage);
			await watchResourceSaves(sharedPage, { hold: false });
			await videoBlock.chooseFile(path);
			await expect(videoBlock.uploading(LARGE_MP4.name)).toBeVisible();
			await expectWriteHeld(sharedPage);

			await sharedPage.getByText("After video", { exact: true }).click();
			await editor.press("Home ArrowUp Delete");
			await expect(videoBlock.uploading(LARGE_MP4.name)).toHaveCount(0);

			await expectWrittenFileGone(sharedPage);
			await editor.assertMarkdown("After video");
		},
	);
});

videoTest.describe("Video block upload", () => {
	/** The upload of `name` shown in its block while the file is saved, with nothing of the empty block beside it. */
	const expectUploadShown = async (videoBlock: VideoBlockPom, name: string) => {
		const uploading = videoBlock.uploading(name);
		await expect(uploading).toHaveAttribute("aria-busy", "true");
		await expect(uploading).toContainText(name);
		await expect(videoBlock.emptyBlock).toHaveCount(0);
		return uploading;
	};

	videoTest(
		"a dropped file shows its upload in its block until it is saved",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown("Before\n\nAfter(*)");
			await holdLargeWrite(sharedPage);

			await dropFiles(sharedPage.getByText("After", { exact: true }), [LARGE_MP4]);

			const uploading = await expectUploadShown(videoBlock, LARGE_MP4.name);
			await videoTest.step(
				"an article saved while a dropped file is saving holds no block for it until the file is saved",
				async () => {
					await expectWriteHeld(sharedPage);
					await editor.assertMarkdown("Before\n\nAfter");
				},
			);
			await releaseHeldWrite(sharedPage);

			await editor.assertMarkdownContains('<video path="./untitled.mp4" width="160px" height="90px" />');
			await expect(uploading).toHaveCount(0);
			await expect.soft(videoBlock.player("untitled.mp4")).toBeVisible();
			expect.soft(await fileExists(sharedPage, "editor/untitled.mp4")).toBe(true);
		},
	);

	videoTest(
		"a file chosen on a block shows its upload in the block until it is saved",
		async ({ editor, sharedPage, videoBlock }, testInfo) => {
			const path = testInfo.outputPath(LARGE_MP4.name);
			writeLargeMp4(path);
			await videoBlock.selectEmpty(editor);
			await holdLargeWrite(sharedPage);

			await videoBlock.chooseFile(path);

			const uploading = await expectUploadShown(videoBlock, LARGE_MP4.name);
			await releaseHeldWrite(sharedPage);
			await editor.assertMarkdownContains('<video path="./untitled.mp4" width="160px" height="90px" />');
			await expect(uploading).toHaveCount(0);
			await expect(videoBlock.player("untitled.mp4")).toBeVisible();
			expect(await fileExists(sharedPage, "editor/untitled.mp4")).toBe(true);
		},
	);
});
