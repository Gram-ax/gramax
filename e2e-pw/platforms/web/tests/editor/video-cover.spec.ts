import { expect, type Locator, type Page } from "@playwright/test";
import { readVideo } from "@utils/videoPlayer";
import { videoTest } from "@web/fixtures/video.fixture";
import type { ArticleEditorPom } from "@web/pom/editor.pom";
import type { VideoBlockPom } from "@web/pom/video-block.pom";
import { TEN_SECONDS, VERTICAL, WEBM } from "@web/utils/videoFiles";
import { fileExists, readBytes, readFile } from "@web/utils/workspaceFiles";

const RED_BYTES = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
	"base64",
);

videoTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"clip.webm": Array.from(TEN_SECONDS),
			"vertical.webm": Array.from(VERTICAL),
			"shot.png": Array.from(RED_BYTES),
		},
	},
});

const png = (base64: string) => ({ name: "cover.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") });

const RED = { name: "cover.png", mimeType: "image/png", buffer: RED_BYTES };
const BLUE = png("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==");
const GREEN = png(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWNgOMEAAAGUAMkUBbBdAAAAAElFTkSuQmCC",
);

const coverButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const chooseCover = async (page: Page, button: string, file: typeof RED) => {
	await expect(coverButton(page, button)).toBeVisible();
	const chooser = page.waitForEvent("filechooser");
	await coverButton(page, button).click();
	await (await chooser).setFiles(file);
};

/** The cover the article names, once it names one other than `previous`. */
const coverOf = async (editor: ArticleEditorPom, previous?: string) => {
	let cover: string | undefined;
	await expect
		.poll(async () => {
			cover = /cover="\.\/([^"]+)"/.exec(await editor.markdown())?.[1];
			return cover !== undefined && cover !== previous;
		})
		.toBe(true);
	return cover;
};

const posterBytes = (player: Locator) =>
	player.evaluate(async (video: HTMLVideoElement) =>
		video.poster ? Array.from(new Uint8Array(await (await fetch(video.poster)).arrayBuffer())) : null,
	);

const colorOf = (page: Page, bytes: Buffer) =>
	page.evaluate(async (data) => {
		const context = new OffscreenCanvas(1, 1).getContext("2d");
		context?.drawImage(await createImageBitmap(new Blob([new Uint8Array(data)])), 0, 0);
		return Array.from(context?.getImageData(0, 0, 1, 1).data.slice(0, 3) ?? []);
	}, Array.from(bytes));

/** The player shows `file` as its cover, and the article's folder holds it under `cover`, maybe re-encoded. */
const expectCover = async (page: Page, player: Locator, cover: string, file: typeof RED) => {
	await expect.poll(() => posterBytes(player)).toEqual(Array.from(file.buffer));
	const [saved, picked] = [
		await colorOf(page, await readBytes(page, `editor/${cover}`)),
		await colorOf(page, file.buffer),
	];
	expect(Math.max(...saved.map((channel, index) => Math.abs(channel - picked[index])))).toBeLessThan(16);
};

/** Gives the selected empty video block a file of the catalog. */
const addVideoFile = async (editor: ArticleEditorPom, videoBlock: VideoBlockPom) => {
	await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: WEBM });
	await editor.assertMarkdownContains('path="./untitled.webm"');
};

videoTest.describe("Video cover", () => {
	videoTest(
		"over a vertical video whose size the article does not store, keeps the video's proportions",
		async ({ editor, videoBlock }) => {
			await editor.setMarkdown('<video path="./vertical.webm" cover="./shot.png" />\n\nAfter video(*)');

			const player = videoBlock.player("vertical.webm");
			await expect(player).toHaveAttribute("poster", /^blob:/);
			await expect
				.poll(async () => {
					const { width, height } = await player.boundingBox();
					return width / height;
				})
				.toBeCloseTo(9 / 16, 2);
			expect(await editor.markdown()).not.toContain("width=");
		},
	);

	videoTest(
		"is added, replaced, deleted and added again from the toolbar of a catalog video, and its file follows it",
		async ({ editor, sharedPage, videoBlock }) => {
			const player = videoBlock.player("untitled.webm");
			let replaced = "";

			await videoTest.step(
				"is added, replaced and deleted from the toolbar of a catalog video, and its file follows it",
				async () => {
					await videoBlock.selectEmpty(editor);
					await expect(coverButton(sharedPage, "Add cover")).toHaveCount(0);
					await addVideoFile(editor, videoBlock);
					const videoBox = await player.boundingBox();

					await chooseCover(sharedPage, "Add cover", RED);
					const added = await coverOf(editor);
					expect(await fileExists(sharedPage, `editor/${added}`)).toBe(true);
					await expect(player).toHaveAttribute("poster", /^blob:/);
					// The square cover is letterboxed: the block keeps the video's ratio.
					expect(await player.boundingBox()).toEqual(videoBox);

					await chooseCover(sharedPage, "Replace cover", BLUE);
					replaced = await coverOf(editor, added);
					expect(await fileExists(sharedPage, `editor/${replaced}`)).toBe(true);
					await expect.poll(() => fileExists(sharedPage, `editor/${added}`)).toBe(false);

					await coverButton(sharedPage, "Delete cover").click();
					await expect.poll(() => editor.markdown()).not.toContain("cover=");
					await expect(player).not.toHaveAttribute("poster");
					await expect.poll(() => fileExists(sharedPage, `editor/${replaced}`)).toBe(false);
					await expect(coverButton(sharedPage, "Add cover")).toBeVisible();
				},
			);

			await videoTest.step("added after a delete, is the one shown and saved", async () => {
				await chooseCover(sharedPage, "Add cover", GREEN);
				const added = await coverOf(editor);
				await expectCover(sharedPage, player, added, GREEN);
				expect.soft(added).not.toBe(replaced);
			});
		},
	);

	videoTest("an undo of its delete brings its file back", async ({ editor, sharedPage, videoBlock }) => {
		await videoBlock.selectEmpty(editor);
		await addVideoFile(editor, videoBlock);
		await chooseCover(sharedPage, "Add cover", RED);
		const cover = await coverOf(editor);
		const saved = await readBytes(sharedPage, `editor/${cover}`);

		await coverButton(sharedPage, "Delete cover").click();
		await expect.poll(() => fileExists(sharedPage, `editor/${cover}`)).toBe(false);

		await editor.focus();
		await editor.press("ControlOrMeta+z");
		await editor.assertMarkdownContains(`cover="./${cover}"`);
		await expect.poll(() => fileExists(sharedPage, `editor/${cover}`)).toBe(true);
		expect(await readBytes(sharedPage, `editor/${cover}`)).toEqual(saved);
	});

	videoTest("replaced twice in a row, is the last pick", async ({ editor, sharedPage, videoBlock }) => {
		await videoBlock.selectEmpty(editor);
		await addVideoFile(editor, videoBlock);
		const player = videoBlock.player("untitled.webm");
		await chooseCover(sharedPage, "Add cover", RED);
		const first = await coverOf(editor);
		await chooseCover(sharedPage, "Replace cover", BLUE);
		const second = await coverOf(editor, first);
		await chooseCover(sharedPage, "Replace cover", GREEN);
		const third = await coverOf(editor, second);

		await expectCover(sharedPage, player, third, GREEN);
		for (const replaced of [first, second])
			await expect.poll(() => fileExists(sharedPage, `editor/${replaced}`)).toBe(false);
	});

	videoTest(
		"of a block cut, then pasted back into its article after a reload, comes back with it and its video",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown('<video path="./clip.webm" cover="./shot.png" />\n\nAfter video(*)');
			await editor.press("Home ArrowUp ControlOrMeta+x");
			await editor.assertMarkdown("After video");
			await expect.poll(() => fileExists(sharedPage, "editor/shot.png")).toBe(false);
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(false);
			await expect.poll(() => readFile(sharedPage, "editor/untitled.md")).not.toContain("clip.webm");

			await editor.reload();
			await editor.focusAtEnd();
			await editor.press("ControlOrMeta+v");

			await editor.assertMarkdownContains('path="./clip.webm"');
			await editor.assertMarkdownContains('cover="./shot.png"');
			const player = videoBlock.player("clip.webm");
			await expectCover(sharedPage, player, "shot.png", RED);
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(true);
			expect.soft(await readBytes(sharedPage, "editor/clip.webm")).toEqual(TEN_SECONDS);
			await expect.poll(() => readVideo(player, (element) => element.duration === 10)).toBe(true);
		},
	);

	videoTest("whose file is gone leaves the first frame in its place", async ({ editor, videoBlock }) => {
		await editor.setMarkdown('<video path="./clip.webm" cover="./gone.png" />\n\nAfter video(*)');
		const player = videoBlock.player("clip.webm");

		await expect(player).toHaveAttribute("src", /#t=0\.1$/);
		await expect(player).not.toHaveAttribute("poster");
	});
});
