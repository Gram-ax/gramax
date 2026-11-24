import { expect, type Locator } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { readVideo } from "@utils/videoPlayer";
import { videoTest } from "@web/fixtures/video.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import type { ArticleEditorPom } from "@web/pom/editor.pom";
import { LFS_POINTER, TEN_SECONDS, VERTICAL } from "@web/utils/videoFiles";
import { readFile } from "@web/utils/workspaceFiles";

videoTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"clip.webm": Array.from(TEN_SECONDS),
			"vertical.webm": Array.from(VERTICAL),
			"pointer.mp4": LFS_POINTER,
		},
	},
});

videoTest.describe("Video block size", () => {
	type Box = { x: number; y: number; width: number; height: number };
	const box = async (locator: Locator): Promise<Box> => {
		const found = await locator.boundingBox();
		expect(found).not.toBeNull();
		return found;
	};
	const top = async (locator: Locator) => (await locator.boundingBox()).y;
	const bottom = async (locator: Locator) => {
		const box = await locator.boundingBox();
		return box.y + box.height;
	};

	for (const { name, file, ratio } of [
		{ name: "horizontal", file: "clip.webm", ratio: 16 / 9 },
		{ name: "vertical", file: "vertical.webm", ratio: 9 / 16 },
	])
		videoTest(
			`a ${name} video takes its own proportions, and its caption and the next block start below it`,
			async ({ editor, sharedPage, videoBlock }) => {
				await editor.setMarkdown(
					`<video path="./${file}" title="Clip" />\n\n<video path="" />\n\nAfter video(*)`,
				);
				const player = videoBlock.player(file);
				await expect.poll(() => readVideo(player, (element) => element.videoWidth)).toBeGreaterThan(0);

				const box = await player.boundingBox();
				expect(box.width / box.height).toBeCloseTo(ratio, 1);
				const viewport = sharedPage.viewportSize();
				expect(box.height).toBeLessThanOrEqual(viewport.height * 0.75 + 1);

				const caption = sharedPage.getByPlaceholder("Caption", { exact: true }).first();
				await expect(caption).toHaveValue("Clip");
				expect(await bottom(player)).toBeLessThanOrEqual(await top(caption));
				const next = videoBlock.emptyBlock;
				expect(await bottom(caption)).toBeLessThanOrEqual(await top(next));
			},
		);

	videoTest("a video without a caption ends above the next block", async ({ editor, videoBlock }) => {
		await editor.setMarkdown('<video path="./clip.webm" />\n\n<video path="" />\n\nAfter video(*)');
		const player = videoBlock.player("clip.webm");
		await expect.poll(() => readVideo(player, (element) => element.videoWidth)).toBeGreaterThan(0);

		const next = videoBlock.emptyBlock;
		expect(await bottom(player)).toBeLessThanOrEqual(await top(next));
	});

	const expectSameBox = (actual: Box, expected: Box) => {
		for (const side of ["x", "y", "width", "height"] as const)
			expect(Math.abs(actual[side] - expected[side]), side).toBeLessThanOrEqual(1);
	};

	for (const { name, file, size, ratio } of [
		{ name: "horizontal", file: "clip.webm", size: 'width="160px" height="90px"', ratio: 16 / 9 },
		{ name: "vertical", file: "vertical.webm", size: 'width="90px" height="160px"', ratio: 9 / 16 },
	])
		videoTest(
			`a ${name} video with a kept frame size keeps its box while its player loads the file`,
			async ({ editor, videoBlock }) => {
				await editor.setMarkdown(`<video path="./${file}" ${size} />\n\n<video path="" />\n\nAfter video(*)`);
				const player = videoBlock.player(file);
				const next = videoBlock.emptyBlock;
				await expect(player).toBeVisible();
				const first = await box(player);
				const nextTop = await top(next);
				expect(first.width / first.height).toBeCloseTo(ratio, 2);

				await expect.poll(() => readVideo(player, (element) => element.videoWidth)).toBeGreaterThan(0);
				expectSameBox(await box(player), first);
				expect(await top(next)).toBeCloseTo(nextTop, 0);
			},
		);

	videoTest(
		"a video not read yet, without a kept frame size, stands in a 16:9 box, not a square",
		async ({ editor, videoBlock }) => {
			await editor.setMarkdown('<video path="./pointer.mp4" />\n\nAfter video(*)');
			await expect(videoBlock.playButton).toBeVisible();
			const beforePlay = await box(videoBlock.box("pointer.mp4"));
			expect(beforePlay.width / beforePlay.height).toBeCloseTo(16 / 9, 2);
		},
	);
});

videoTest.describe("Video block in a legacy catalog", () => {
	// A catalog without a syntax writes its articles with square-bracket tags.
	const makeLegacy = async (catalogPage: CatalogPage, editor: ArticleEditorPom) => {
		await evaluateOnApp(catalogPage.raw, async () => {
			const app = await window.app!;
			await app.wm
				.current()
				.getFileProvider()
				.write(window.debug.intoPath("editor/doc-root.yml"), "title: Legacy\n");
		});
		await editor.reload();
	};

	videoTest(
		"a chosen video keeps its frame size in the article, and holds its proportions after a reload",
		async ({ catalogPage, editor, sharedPage, videoBlock }) => {
			await makeLegacy(catalogPage, editor);
			await videoBlock.selectEmpty(editor);

			await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: VERTICAL });

			await expect
				.poll(() => readFile(sharedPage, "editor/untitled.md"))
				.toContain("[video:./untitled.webm:::90px:160px]");

			await editor.reload();
			const player = videoBlock.player("untitled.webm");
			await expect(player).toBeVisible();
			const reloaded = await player.boundingBox();
			expect(reloaded.width / reloaded.height).toBeCloseTo(9 / 16, 2);
		},
	);
});

videoTest.describe("Empty video block", () => {
	const EMPTY_BLOCK_INSTRUCTIONS = "On the additional panel, click “Video link” or “Choose file”.";

	videoTest("the empty block holds its whole text on a phone's width", async ({ editor, sharedPage, videoBlock }) => {
		const viewport = sharedPage.viewportSize();
		await sharedPage.setViewportSize({ width: 375, height: 812 });
		try {
			await editor.setMarkdown('<video path="" />\n\nAfter video(*)');

			const placeholder = videoBlock.emptyBlock;
			const instructions = placeholder.getByText(EMPTY_BLOCK_INSTRUCTIONS, { exact: true });
			await expect(instructions).toBeVisible();
			const fit = await placeholder.evaluate((element) => ({
				scrollWidth: element.scrollWidth,
				clientWidth: element.clientWidth,
				scrollHeight: element.scrollHeight,
				clientHeight: element.clientHeight,
			}));
			expect(fit.scrollWidth, "no text runs past the block's sides").toBeLessThanOrEqual(fit.clientWidth);
			expect(fit.scrollHeight, "no text is cut off at the block's bottom").toBeLessThanOrEqual(fit.clientHeight);
			const block = await placeholder.boundingBox();
			const text = await instructions.boundingBox();
			expect(text.y + text.height).toBeLessThanOrEqual(block.y + block.height);
			expect(text.x + text.width).toBeLessThanOrEqual(block.x + block.width);
			expect(block.x + block.width).toBeLessThanOrEqual(375);
		} finally {
			if (viewport) await sharedPage.setViewportSize(viewport);
		}
	});
});
