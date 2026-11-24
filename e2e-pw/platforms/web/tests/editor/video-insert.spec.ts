import { expect, type Locator, type Page } from "@playwright/test";
import { readVideo } from "@utils/videoPlayer";
import { videoTest } from "@web/fixtures/video.fixture";
import type { ArticleEditorPom } from "@web/pom/editor.pom";
import {
	AV1,
	HEVC_MOV,
	LARGE_MP4_BYTES,
	MOV,
	MP4,
	MP4_FILE,
	transferFiles,
	WEBM,
	writeLargeMp4,
} from "@web/utils/videoFiles";
import { fileExists, fileSize, readFile } from "@web/utils/workspaceFiles";

/** Chromium reads H.265 with the system's decoder alone: macOS has one, the Linux of the CI image has none. */
const decodesH265 = (page: Page) =>
	page.evaluate(() =>
		VideoDecoder.isConfigSupported({ codec: "hvc1.1.6.L30.90", codedWidth: 64, codedHeight: 36 }).then(
			(answer) => answer.supported === true,
			() => false,
		),
	);

/**
 * Every value the conversion's progress bar takes, from the moment it is called: a short clip is converted faster than
 * a poll. Only the dialog is watched: the player that comes after has a seek slider with values of its own.
 */
const recordProgress = (dialog: Locator) =>
	dialog.evaluate((element) => {
		const seen: number[] = [];
		const observer = new MutationObserver((mutations) => {
			for (const { target } of mutations) {
				const value = (target as Element).getAttribute("aria-valuenow");
				if (value !== null) seen.push(Number(value));
			}
		});
		observer.observe(element, { subtree: true, attributes: true, attributeFilter: ["aria-valuenow"] });
		(window as unknown as { progressSeen: () => number[] }).progressSeen = () => {
			observer.disconnect();
			return seen;
		};
	});

const progressSeen = (page: Page) =>
	page.evaluate(() => (window as unknown as { progressSeen: () => number[] }).progressSeen());

const convertToMp4 = async (page: Page, editor: ArticleEditorPom, convertedSize: string) => {
	const alert = page.getByRole("alertdialog");
	await recordProgress(alert);
	await alert.getByRole("button", { name: "Convert to MP4", exact: true }).click();

	await editor.assertMarkdownContains(`<video path="./untitled.mp4" ${convertedSize} />`);
	await expect(alert).toBeHidden();
	const seen = await progressSeen(page);
	expect(seen.length).toBeGreaterThan(0);
	expect(Math.max(...seen)).toBeGreaterThanOrEqual(50);
	expect(seen).toEqual([...seen].sort((a, b) => a - b));
	const saved = await readFile(page, "editor/untitled.mp4");
	expect(Buffer.from(saved).subarray(4, 8).toString("latin1")).toBe("ftyp");
};

videoTest.describe("Video block file", () => {
	videoTest(
		"the file button opens a file picker and the link window has no upload",
		async ({ editor, sharedPage, videoBlock }) => {
			await videoBlock.selectEmpty(editor);

			const chooser = sharedPage.waitForEvent("filechooser");
			await videoBlock.chooseFileButton.click();
			expect((await chooser).isMultiple()).toBe(false);

			await videoBlock.linkButton.click();
			await expect(videoBlock.linkField).toBeVisible();
			const linkWindow = sharedPage.getByRole("dialog").filter({ has: videoBlock.linkField });
			await expect(linkWindow.getByRole("button")).toHaveCount(0);
		},
	);

	videoTest(
		"a chosen video is saved next to the article and shows its first frame before Play",
		async ({ editor, sharedPage, videoBlock }) => {
			await videoBlock.selectEmpty(editor);

			await videoBlock.chooseFile({ name: "Clip.webm", mimeType: "video/webm", buffer: WEBM });

			await editor.assertMarkdownContains('<video path="./untitled.webm" width="160px" height="90px" />');
			await expect
				.poll(() => readFile(sharedPage, "editor/untitled.md"))
				.toContain('<video path="./untitled.webm" width="160px" height="90px" />');
			expect(await fileExists(sharedPage, "editor/untitled.webm")).toBe(true);
			const player = videoBlock.player("untitled.webm");
			await expect
				.poll(() => readVideo(player, (element) => element.readyState >= 2 && element.videoWidth > 0))
				.toBe(true);
			expect(await readVideo(player, (element) => element.paused)).toBe(true);
		},
	);

	videoTest("a dropped video of a format no block plays becomes an attachment", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("Before\n\nAfter(*)");

		await transferFiles(sharedPage.getByText("After", { exact: true }), "drop", [
			{ name: "clip.asf", type: "video/x-ms-asf", bytes: MP4 },
		]);

		await editor.assertMarkdownContains(".asf");
		expect(await editor.markdown()).not.toContain("<video");
		await expect(sharedPage.getByRole("alertdialog")).toHaveCount(0);
	});

	videoTest(
		"a dropped WebM the system gave no type becomes a video block that loads",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown("Before\n\nAfter(*)");

			await transferFiles(sharedPage.getByText("After", { exact: true }), "drop", [
				{ name: "clip.webm", type: "", bytes: WEBM },
			]);

			await editor.assertMarkdownContains(
				'Before\n\nAfter\n\n<video path="./untitled.webm" width="160px" height="90px" />',
			);
			const player = videoBlock.player("untitled.webm");
			await expect.poll(() => readVideo(player, (element) => element.videoWidth)).toBe(160);
		},
	);

	videoTest(
		"a WebM in AV1 asks first and is saved once the author agrees",
		async ({ editor, sharedPage, videoBlock }) => {
			await videoBlock.selectEmpty(editor);

			await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: AV1 });

			const alert = sharedPage.getByRole("alertdialog");
			await expect(alert.getByText("Some browsers may not play the video", { exact: true })).toBeVisible();
			await alert.getByRole("button", { name: "Upload anyway", exact: true }).click();
			await editor.assertMarkdownContains('path="./untitled.webm"');
			expect(await fileExists(sharedPage, "editor/untitled.webm")).toBe(true);
		},
	);

	videoTest(
		"a video of a hundred megabytes is saved next to the article",
		async ({ editor, sharedPage, videoBlock }, testInfo) => {
			const path = testInfo.outputPath("large.mp4");
			writeLargeMp4(path);
			await videoBlock.selectEmpty(editor);

			await videoBlock.chooseFile(path);

			await editor.assertMarkdownContains('<video path="./untitled.mp4" width="160px" height="90px" />');
			expect(await fileSize(sharedPage, "editor/untitled.mp4")).toBe(LARGE_MP4_BYTES);
		},
	);

	videoTest("a MOV in H.264 is saved as an MP4 without a question", async ({ editor, sharedPage, videoBlock }) => {
		await videoBlock.selectEmpty(editor);

		await videoBlock.chooseFile({ name: "clip.mov", mimeType: "video/quicktime", buffer: MOV });

		await editor.assertMarkdownContains('<video path="./untitled.mp4" width="64px" height="36px" />');
		await expect(sharedPage.getByRole("alertdialog")).toBeHidden();
		const saved = await readFile(sharedPage, "editor/untitled.mp4");
		expect(Buffer.from(saved).subarray(4, 12).toString("latin1")).toBe("ftypisom");
		expect(await fileExists(sharedPage, "editor/untitled.mov")).toBe(false);
	});

	videoTest("an MP4 named as a MOV is saved as the MP4 it is", async ({ editor, sharedPage, videoBlock }) => {
		await videoBlock.selectEmpty(editor);

		await videoBlock.chooseFile({ name: "clip.mov", mimeType: "video/quicktime", buffer: MP4 });

		await editor.assertMarkdownContains('<video path="./untitled.mp4" width="160px" height="90px" />');
		expect(await fileExists(sharedPage, "editor/untitled.mov")).toBe(false);
	});

	videoTest(
		"a MOV in H.265 warns of sound only, and once uploaded anyway is saved as an MP4 turned as it was",
		async ({ editor, sharedPage, videoBlock }) => {
			await videoBlock.selectEmpty(editor);

			await videoBlock.chooseFile({ name: "IMG_0001.MOV", mimeType: "video/quicktime", buffer: HEVC_MOV });

			const alert = sharedPage.getByRole("alertdialog");
			await expect(alert.getByText("Some browsers will play only the sound", { exact: true })).toBeVisible();
			await alert.getByRole("button", { name: "Upload anyway", exact: true }).click();
			await editor.assertMarkdownContains('<video path="./untitled.mp4" width="36px" height="64px" />');
		},
	);

	videoTest("keys pressed while the codec dialog is open stay out of the article", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("Before\n\nAfter(*)");

		await transferFiles(editor.proseMirror, "paste", [
			{ name: "IMG_0001.MOV", type: "video/quicktime", bytes: HEVC_MOV },
		]);

		const alert = sharedPage.getByRole("alertdialog");
		await expect(alert.getByText("Some browsers will play only the sound", { exact: true })).toBeVisible();
		await expect(alert.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
		await sharedPage.keyboard.type("XYZ");
		await sharedPage.keyboard.press("Enter");
		await expect(alert).toBeHidden();
		await editor.assertMarkdown("Before\n\nAfter");
		expect(await fileExists(sharedPage, "editor/untitled.mp4")).toBe(false);
	});

	videoTest(
		"a WebM in AV1 is converted to an MP4, its progress shown",
		async ({ editor, sharedPage, videoBlock }) => {
			await videoBlock.selectEmpty(editor);

			await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: AV1 });

			await convertToMp4(sharedPage, editor, 'width="160px" height="90px"');
		},
	);

	videoTest(
		"a MOV in H.265 the browser cannot read offers no conversion and says why",
		async ({ editor, sharedPage, videoBlock }) => {
			videoTest.skip(await decodesH265(sharedPage), "this browser reads H.265, so it converts the video");
			await videoBlock.selectEmpty(editor);

			await videoBlock.chooseFile({ name: "IMG_0001.MOV", mimeType: "video/quicktime", buffer: HEVC_MOV });

			const alert = sharedPage.getByRole("alertdialog");
			await expect(alert.getByRole("button", { name: "Convert to MP4", exact: true })).toBeDisabled();
			await expect(
				alert.getByText("This browser cannot read a video in this format to convert it.", { exact: true }),
			).toBeVisible();
			await expect(alert.getByRole("link", { name: "Learn more", exact: true })).toBeVisible();
		},
	);

	videoTest(
		"a file with no video asks first with Cancel in focus, and is not saved when the author cancels",
		async ({ editor, sharedPage, videoBlock }) => {
			await videoBlock.selectEmpty(editor);

			await videoBlock.chooseFile({
				name: "clip.mov",
				mimeType: "video/quicktime",
				buffer: Buffer.alloc(4096, 7),
			});

			const alert = sharedPage.getByRole("alertdialog");
			await expect(alert.getByText("No video found in the file", { exact: true })).toBeVisible();
			await expect(alert.getByRole("button", { name: "Convert to MP4", exact: true })).toBeHidden();
			const cancel = alert.getByRole("button", { name: "Cancel", exact: true });
			await expect(cancel).toBeFocused();
			await cancel.click();
			await expect(alert).toBeHidden();
			await editor.assertMarkdown("<video />\n\nAfter video");
			expect(await fileExists(sharedPage, "editor/untitled.mov")).toBe(false);
		},
	);
});

videoTest.describe("Video files placed in the article", () => {
	videoTest(
		"a video pasted in the middle of a paragraph goes after the paragraph, not inside it",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown("Bef(*)ore\n\nAfter");

			await transferFiles(editor.proseMirror, "paste", [MP4_FILE]);

			await editor.assertMarkdown(
				'Before\n\n<video path="./untitled.mp4" width="160px" height="90px" />\n\nAfter',
			);
			expect.soft(await fileExists(sharedPage, "editor/untitled.mp4")).toBe(true);
		},
	);

	videoTest("a video pasted in the title goes right after the title", async ({ editor }) => {
		await editor.setMarkdown("Before\n\nAfter");
		await editor.focusAtTitleEnd();

		await transferFiles(editor.proseMirror, "paste", [MP4_FILE]);

		await editor.assertMarkdown('<video path="./untitled.mp4" width="160px" height="90px" />\n\nBefore\n\nAfter');
	});

	videoTest("dropped videos keep the order they came in", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("Before\n\nAfter(*)");

		await transferFiles(sharedPage.getByText("After", { exact: true }), "drop", [
			MP4_FILE,
			{ name: "clip.webm", type: "video/webm", bytes: WEBM },
		]);

		await editor.assertMarkdown(
			'Before\n\nAfter\n\n<video path="./untitled.mp4" width="160px" height="90px" />\n\n<video path="./untitled.webm" width="160px" height="90px" />',
		);
	});

	videoTest("one undo takes a dropped video away whole", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("Before\n\nAfter(*)");
		await transferFiles(sharedPage.getByText("After", { exact: true }), "drop", [MP4_FILE]);
		await editor.assertMarkdownContains('<video path="./untitled.mp4" width="160px" height="90px" />');

		await sharedPage.getByText("After", { exact: true }).click();
		await editor.press("ControlOrMeta+z");

		await editor.assertMarkdown("Before\n\nAfter");
	});

	videoTest("videos pasted along with rich text are left to the text paste", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("Before\n\nAfter(*)");

		await transferFiles(editor.proseMirror, "paste", [MP4_FILE], {
			"text/plain": "Pasted paragraph",
			"text/html": "<p>Pasted paragraph</p>",
		});

		await editor.assertMarkdownContains("Pasted paragraph");
		expect(await editor.markdown()).not.toContain("<video");
		expect(await fileExists(sharedPage, "editor/untitled.mp4")).toBe(false);
	});
});
