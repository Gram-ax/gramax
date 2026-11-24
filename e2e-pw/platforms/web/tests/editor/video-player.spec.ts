import { expect, type Locator, type Page } from "@playwright/test";
import { readVideo } from "@utils/videoPlayer";
import { videoTest } from "@web/fixtures/video.fixture";
import type { ArticleEditorPom } from "@web/pom/editor.pom";
import type { VideoBlockPom } from "@web/pom/video-block.pom";
import { LFS_POINTER, TEN_SECONDS } from "@web/utils/videoFiles";
import { fileExists } from "@web/utils/workspaceFiles";

videoTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"clip.webm": Array.from(TEN_SECONDS),
			"bad.mp4": Array.from(Buffer.alloc(4096, 7)),
			"pointer.mp4": LFS_POINTER,
		},
	},
});

const currentTime = (player: Locator) => readVideo(player, (element) => element.currentTime);

/** A ten-second video the author has just added next to the article, its block not selected. */
const showTenSecondVideo = async (editor: ArticleEditorPom, page: Page, videoBlock: VideoBlockPom) => {
	await videoBlock.selectEmpty(editor);
	await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: TEN_SECONDS });
	await editor.assertMarkdownContains('path="./untitled.webm"');
	await page.getByText("After video", { exact: true }).click();
	const player = videoBlock.player("untitled.webm");
	await expect.poll(() => readVideo(player, (element) => element.duration)).toBe(10);
	await expect(videoBlock.chooseFileButton).toBeHidden();
	return player;
};

const controlsOf = (frame: Locator) => frame.getByRole("toolbar", { name: "Video controls", exact: true });

const seekLineAt = async (frame: Locator, share: number) => {
	const box = await frame.getByTestId("video-seek").boundingBox();
	return { x: box.x + box.width * share, y: box.y + box.height / 2 };
};

const pointAt = async (frame: Locator, xShare: number, yShare: number) => {
	const box = await frame.boundingBox();
	return { x: box.x + box.width * xShare, y: box.y + box.height * yShare };
};

const drag = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	for (let step = 1; step <= 10; step++)
		await page.mouse.move(from.x + ((to.x - from.x) * step) / 10, from.y + ((to.y - from.y) * step) / 10);
	await page.mouse.up();
};

const REM = 16;

/** The bar floats centred at the bottom, as wide as the player allows up to `widest`. */
const expectBarCentredWithin = async (frame: Locator, controls: Locator, widest: number) => {
	await expect
		.poll(
			async () => {
				const player = await frame.boundingBox();
				const bar = await controls.boundingBox();
				const left = bar.x - player.x;
				const right = player.x + player.width - (bar.x + bar.width);
				return Math.abs(left - right) <= 1 && bar.width <= widest + 0.5 && bar.width <= player.width;
			},
			{ message: `the bar is centred and at most ${widest} px wide` },
		)
		.toBe(true);
};

const isPaused = (player: Locator) => readVideo(player, (element) => element.paused);

videoTest.describe("Video block player", () => {
	videoTest(
		"the seek line takes a click and a drag, leaves the block unselected, and the video plays on from there",
		async ({ editor, sharedPage, videoBlock }) => {
			const player = await showTenSecondVideo(editor, sharedPage, videoBlock);
			const frame = videoBlock.frame("untitled.webm");
			const middle = await seekLineAt(frame, 0.5);

			await sharedPage.mouse.click(middle.x, middle.y);
			await expect
				.poll(() => currentTime(player), { message: "a click on the middle of the seek line seeks there" })
				.toBeCloseTo(5, 0);

			await drag(sharedPage, middle, await seekLineAt(frame, 0.1));
			await expect
				.poll(() => currentTime(player), { message: "a drag along the seek line scrubs toward the start" })
				.toBeLessThan(2);
			await editor.assertMarkdown('<video path="./untitled.webm" width="160px" height="90px" />\n\nAfter video');
			await expect(videoBlock.chooseFileButton, "the controls act on the video, not on the block").toBeHidden();
			await editor.assertBlockNotSelected(frame);

			const scrubbedTo = await currentTime(player);
			await readVideo(player, (element) => element.play());
			await expect
				.poll(() => readVideo(player, (element) => (element.paused ? 0 : element.currentTime)))
				.toBeGreaterThan(scrubbedTo + 0.2);
		},
	);

	videoTest(
		"a click on the player's picture selects the block and starts the video",
		async ({ editor, sharedPage, videoBlock }) => {
			const player = await showTenSecondVideo(editor, sharedPage, videoBlock);

			await videoBlock.frame("untitled.webm").click();

			await expect(videoBlock.chooseFileButton).toBeVisible();
			await expect.poll(() => isPaused(player)).toBe(false);
		},
	);

	videoTest("the block is still moved by dragging its picture", async ({ editor, sharedPage, videoBlock }) => {
		await showTenSecondVideo(editor, sharedPage, videoBlock);
		const after = await sharedPage.getByText("After video", { exact: true }).boundingBox();

		await drag(sharedPage, await pointAt(videoBlock.frame("untitled.webm"), 1 / 3, 1 / 3), {
			x: after.x + after.width - 2,
			y: after.y + after.height / 2,
		});

		await editor.assertMarkdown('After video\n\n<video path="./untitled.webm" width="160px" height="90px" />');
	});

	videoTest(
		"a catalog video file is in its player at once, paused on its first frame, with no Play to wait for",
		async ({ editor, videoBlock }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\nAfter video(*)');

			const player = videoBlock.player("clip.webm");
			await expect
				.poll(() => readVideo(player, (video) => video.paused && video.readyState >= video.HAVE_CURRENT_DATA), {
					message: "the player holds a decoded frame without playing",
				})
				.toBe(true);
			await expect(videoBlock.playButton).toHaveCount(0);
			expect(await readVideo(player, (video) => video.duration)).toBe(10);
			expect(await readVideo(player, (video) => video.controls), "the browser draws no controls of its own").toBe(
				false,
			);
		},
	);
});

videoTest.describe("Video player controls", () => {
	/** The catalog's ten-second video in its player, below the paragraph the cursor is in. */
	const openPlayer = async (editor: ArticleEditorPom, videoBlock: VideoBlockPom) => {
		await editor.setMarkdown('<video path="./clip.webm" />\n\nAfter video(*)');
		const player = videoBlock.player("clip.webm");
		await expect.poll(() => readVideo(player, (video) => video.duration)).toBe(10);
		const frame = videoBlock.frame("clip.webm");
		return { player, frame, controls: controlsOf(frame) };
	};

	videoTest(
		"Play and Pause of the bar, a click on the picture and Space start and stop the video",
		async ({ editor, sharedPage, videoBlock }) => {
			const { player, frame, controls } = await openPlayer(editor, videoBlock);

			await controls.getByRole("button", { name: "Play", exact: true }).click();
			await expect.poll(() => isPaused(player)).toBe(false);
			await controls.getByRole("button", { name: "Pause", exact: true }).click();
			await expect.poll(() => isPaused(player)).toBe(true);

			await frame.click({ position: { x: 16, y: 16 } });
			await expect.poll(() => isPaused(player), { message: "a click on the picture plays" }).toBe(false);
			await sharedPage.keyboard.press("Space");
			await expect.poll(() => isPaused(player), { message: "Space pauses the focused player" }).toBe(true);
			await editor.assertMarkdown('<video path="./clip.webm" />\n\nAfter video');
		},
	);

	videoTest("the arrows move the video by five seconds", async ({ editor, sharedPage, videoBlock }) => {
		const { player, frame } = await openPlayer(editor, videoBlock);
		await frame.click({ position: { x: 16, y: 16 } });
		await expect.poll(() => isPaused(player)).toBe(false);
		await sharedPage.keyboard.press("Space");
		await expect.poll(() => isPaused(player)).toBe(true);
		const from = await currentTime(player);

		await sharedPage.keyboard.press("ArrowRight");
		await expect.poll(() => currentTime(player)).toBeCloseTo(from + 5, 1);
		await sharedPage.keyboard.press("ArrowLeft");
		await expect.poll(() => currentTime(player)).toBeCloseTo(from, 1);
		await editor.assertMarkdown('<video path="./clip.webm" />\n\nAfter video');
	});

	videoTest("the speed menu sets the playback rate", async ({ editor, sharedPage, videoBlock }) => {
		const { player, controls } = await openPlayer(editor, videoBlock);

		await controls.getByRole("button", { name: "Speed", exact: true }).click();
		await sharedPage.getByRole("menuitemradio", { name: "1.5×", exact: true }).click();

		await expect.poll(() => readVideo(player, (video) => video.playbackRate)).toBe(1.5);
		await expect(controls.getByRole("button", { name: "Speed", exact: true })).toHaveText("1.5×");
	});

	videoTest(
		"a click into the text while the speed menu is open leaves the typing to the article",
		async ({ editor, sharedPage, videoBlock }) => {
			const { player, controls } = await openPlayer(editor, videoBlock);
			await controls.getByRole("button", { name: "Speed", exact: true }).click();
			const menu = sharedPage.getByRole("menu", { name: "Speed", exact: true });
			await expect(menu).toBeVisible();

			await sharedPage.getByText("After video", { exact: true }).click();
			await expect(menu).toHaveCount(0);
			await editor.press("End");
			await editor.type(" more");

			await editor.assertMarkdown('<video path="./clip.webm" />\n\nAfter video more');
			expect(await readVideo(player, (video) => video.muted), "M goes into the text, not to the player").toBe(
				false,
			);
		},
	);

	videoTest("Mute and M switch the sound off and on", async ({ editor, sharedPage, videoBlock }) => {
		const { player, frame, controls } = await openPlayer(editor, videoBlock);

		await controls.getByRole("button", { name: "Mute", exact: true }).click();
		await expect.poll(() => readVideo(player, (video) => video.muted)).toBe(true);
		await expect(controls.getByRole("button", { name: "Unmute", exact: true })).toBeVisible();

		await frame.click({ position: { x: 16, y: 16 } });
		await sharedPage.keyboard.press("m");
		await expect.poll(() => readVideo(player, (video) => video.muted)).toBe(false);
	});

	videoTest(
		"the volume opens above the speaker, stays through a click and a drag, and closes once the pointer leaves",
		async ({ editor, sharedPage, videoBlock }) => {
			const { player, controls } = await openPlayer(editor, videoBlock);
			const slider = sharedPage.getByRole("slider", { name: "Volume", exact: true });
			const widthBefore = (await controls.boundingBox()).width;
			await expect(slider).toBeHidden();

			await controls.getByRole("button", { name: "Mute", exact: true }).hover();
			await expect(slider).toBeVisible();
			expect((await controls.boundingBox()).width, "the bar keeps its width").toBe(widthBefore);
			expect((await slider.boundingBox()).y, "the slider stands above the bar").toBeLessThan(
				(await controls.boundingBox()).y,
			);

			await controls.getByRole("button", { name: "Mute", exact: true }).click();
			await expect.poll(() => readVideo(player, (video) => video.muted)).toBe(true);
			await expect(slider, "a click on the speaker keeps the slider").toBeVisible();

			const thumb = await slider.boundingBox();
			const thumbCenter = { x: thumb.x + thumb.width / 2, y: thumb.y + thumb.height / 2 };
			await drag(sharedPage, thumbCenter, { x: thumbCenter.x, y: thumbCenter.y - 40 });
			await expect
				.poll(() => readVideo(player, (video) => !video.muted && video.volume > 0), {
					message: "a drag up turns the sound back on",
				})
				.toBe(true);
			await expect(slider, "a drag on the slider keeps it").toBeVisible();

			await sharedPage.getByText("After video", { exact: true }).hover();
			await expect(slider).toBeHidden();
		},
	);

	videoTest(
		"Tab leads from the speaker into the volume slider and on out of it",
		async ({ editor, sharedPage, videoBlock }) => {
			const { player, frame, controls } = await openPlayer(editor, videoBlock);
			const play = controls.getByRole("button", { name: "Play", exact: true });
			const mute = controls.getByRole("button", { name: "Mute", exact: true });
			const slider = sharedPage.getByRole("slider", { name: "Volume", exact: true });
			await frame.click({ position: { x: 16, y: 16 } });
			await expect.poll(() => isPaused(player)).toBe(false);
			await sharedPage.keyboard.press("Space");
			await expect.poll(() => isPaused(player)).toBe(true);

			await expect(
				frame.getByRole("button", { name: "Play", exact: true }),
				"the round Play over the paused picture, the first stop, and the bar's",
			).toHaveCount(2);
			await sharedPage.keyboard.press("Tab");
			await sharedPage.keyboard.press("Tab");
			await expect(play).toBeFocused();
			await sharedPage.keyboard.press("ArrowRight");
			await expect(mute).toBeFocused();
			await expect(slider, "the speaker's focus opens the slider").toBeVisible();

			await sharedPage.keyboard.press("Tab");
			await expect(slider).toBeFocused();
			await sharedPage.keyboard.press("ArrowDown");
			await sharedPage.keyboard.press("ArrowDown");
			await expect.poll(() => readVideo(player, (video) => video.volume)).toBeCloseTo(0.8, 2);

			await sharedPage.keyboard.press("Shift+Tab");
			await expect(mute).toBeFocused();
			await sharedPage.keyboard.press("Tab");
			await expect(slider).toBeFocused();
			await sharedPage.keyboard.press("Tab");
			await expect(slider, "Tab goes on past the slider and the speaker").toBeHidden();
			await expect(mute).not.toBeFocused();
		},
	);

	videoTest("full screen takes the player with its controls, not the bare video", async ({ editor, videoBlock }) => {
		const { frame, controls } = await openPlayer(editor, videoBlock);
		const isFullscreen = () => frame.evaluate((element) => document.fullscreenElement === element);
		const frameOf = () =>
			frame.evaluate((element) => {
				const style = getComputedStyle(element);
				return { outline: style.outlineStyle, shadow: style.boxShadow };
			});
		await expectBarCentredWithin(frame, controls, 36 * REM);
		await editor.press("ArrowUp");
		await expect
			.poll(async () => (await frameOf()).outline, { message: "the selected block is framed" })
			.not.toBe("none");

		await controls.getByRole("button", { name: "Full screen", exact: true }).click();
		await expect.poll(isFullscreen).toBe(true);
		await expectBarCentredWithin(frame, controls, 48 * REM);
		await expect
			.poll(frameOf, { message: "full screen draws neither the block's frame nor its shadow" })
			.toEqual({ outline: "none", shadow: "none" });

		await controls.getByRole("button", { name: "Exit full screen", exact: true }).click();
		await expect.poll(isFullscreen).toBe(false);
	});

	videoTest(
		"a double click on the picture goes full screen and back, and neither plays nor selects",
		async ({ editor, sharedPage, videoBlock }) => {
			const { player, frame } = await openPlayer(editor, videoBlock);
			const isFullscreen = () => frame.evaluate((element) => document.fullscreenElement === element);
			const plays = await player.evaluateHandle((video) => {
				const count = { value: 0 };
				video.addEventListener("play", () => count.value++);
				return count;
			});

			await frame.dblclick({ position: { x: 16, y: 16 } });
			await expect.poll(isFullscreen).toBe(true);
			expect(await sharedPage.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("");
			await frame.dblclick({ position: { x: 16, y: 16 } });
			await expect.poll(isFullscreen).toBe(false);

			// A single click plays after the wait a double click cancels: once it has, a play of the double clicks is in.
			await frame.click({ position: { x: 16, y: 16 } });
			await expect.poll(() => isPaused(player)).toBe(false);
			expect(await plays.evaluate((count) => count.value), "only the single click starts the video").toBe(1);
			await editor.assertMarkdown('<video path="./clip.webm" />\n\nAfter video');
		},
	);

	videoTest(
		"in the browser's picture in picture the page shows where the video went and brings it back",
		async ({ editor, sharedPage, videoBlock }) => {
			const { player, frame, controls } = await openPlayer(editor, videoBlock);
			const inWindow = () => readVideo(player, (video) => document.pictureInPictureElement === video);
			videoTest.skip(
				!(await sharedPage.evaluate(() => document.pictureInPictureEnabled)),
				"This Chromium offers no picture in picture; the placeholder is in the player's story.",
			);

			// The browser's own pop-out button is out of the page's reach; a click gives the request the gesture it needs.
			await readVideo(player, (video) =>
				document.addEventListener("click", () => video.requestPictureInPicture(), {
					once: true,
					capture: true,
				}),
			);
			await sharedPage.getByText("After video", { exact: true }).click();
			await expect.poll(inWindow).toBe(true);
			await expect(
				frame.getByRole("paragraph").getByText("Playing in a separate window", { exact: true }),
			).toBeVisible();
			await expect(controls).toHaveCount(0);

			await frame.getByRole("button", { name: "Bring back", exact: true }).click();
			await expect.poll(inWindow).toBe(false);
			await expect(controls).toBeVisible();
		},
	);
});

videoTest.describe("Video block before Play", () => {
	videoTest("a click on a catalog video's box selects its block in a frame", async ({ editor, videoBlock }) => {
		await editor.setMarkdown('<video path="./pointer.mp4" />\n\nAfter video(*)');
		const box = videoBlock.box("pointer.mp4");
		await expect(box.getByRole("button", { name: "Play", exact: true })).toBeVisible();
		await expect
			.soft(box.getByText("pointer.mp4", { exact: true }), "the file name is not shown as text")
			.toHaveCount(0);
		await editor.assertBlockNotSelected(box);

		await box.click({ position: { x: 8, y: 8 } });

		await expect(videoBlock.chooseFileButton).toBeVisible();
		await editor.assertBlockSelected(box);
		await expect(videoBlock.player("pointer.mp4")).toHaveCount(0);
	});

	videoTest(
		"an arrow from the text next to a catalog video selects it in a frame",
		async ({ editor, videoBlock }) => {
			for (const { name, markdown, key } of [
				{
					name: "the arrow up from the paragraph below",
					markdown: '<video path="./pointer.mp4" />\n\n(*)After video',
					key: "ArrowUp",
				},
				{
					name: "the arrow down from the paragraph above",
					markdown: 'Before video(*)\n\n<video path="./pointer.mp4" />',
					key: "ArrowDown",
				},
				{
					name: "the arrow down from a list item above",
					markdown: '- Item(*)\n\n<video path="./pointer.mp4" />',
					key: "ArrowDown",
				},
			])
				await videoTest.step(`${name} selects a catalog video in a frame`, async () => {
					await editor.setMarkdown(markdown);
					const box = videoBlock.box("pointer.mp4");
					await expect(box.getByRole("button", { name: "Play", exact: true })).toBeVisible();

					await editor.press(key);

					await expect(videoBlock.chooseFileButton).toBeVisible();
					await editor.assertBlockSelected(box);
				});
		},
	);

	videoTest(
		"a catalog video whose file is not there names it and offers no retry",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown('<video path="./missing.mp4" />\n\nAfter video(*)');

			const box = videoBlock.box("missing.mp4");
			await expect(box.getByText("File not found: missing.mp4", { exact: true })).toBeVisible();
			await expect(sharedPage.getByRole("button", { name: "Retry", exact: true })).toHaveCount(0);
			await expect(videoBlock.playButton).toHaveCount(0);
			expect(await fileExists(sharedPage, "editor/missing.mp4")).toBe(false);
		},
	);

	videoTest(
		"a catalog file the player cannot read says to save it as MP4, not that playback broke",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown('<video path="./bad.mp4" />\n\nAfter video(*)');
			const box = videoBlock.box("bad.mp4");

			await expect(
				box.getByText(
					"Could not play the video: its format may not be supported here. Save the video as MP4 (H.264).",
					{ exact: true },
				),
			).toBeVisible();
			await expect(box.getByText("Could not play the video", { exact: true })).toHaveCount(0);
			await expect(box.getByRole("link", { name: "Learn more", exact: true })).toHaveAttribute(
				"href",
				"https://gram.ax/resources/docs/en/article/editor/video#formats-and-codecs",
			);
			await expect(sharedPage.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
		},
	);
});
