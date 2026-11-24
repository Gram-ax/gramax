import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { readVideo, videoPlayer } from "@utils/videoPlayer";
import { editorTest } from "@web/fixtures/editor.fixture";

const image = (alt: string) => `<image src="./img.png" alt="${alt}" width="300px" height="200px" />`;
const video = (name: string, width: number, height: number, scale = "100%") =>
	`<video path="./${name}" width="${width}px" height="${height}px" scale="${scale}" />`;
const before = Array.from({ length: 30 }, (_, index) => `Paragraph ${index + 1}`).join("\n\n");

const center = async (element: Locator) => {
	const box = await element.boundingBox();
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const captureDropScroll = (page: Page) =>
	page.evaluate(() => {
		document.addEventListener(
			"drop",
			() => {
				const article = window.debug.editor.storage.editorContext.articleRef.current;
				sessionStorage.setItem("gallery-drop-scroll", String(article.scrollTop));
			},
			{ capture: true, once: true },
		);
	});

const expectScrollPreserved = (page: Page) =>
	expect
		.poll(() =>
			page.evaluate(() => {
				const article = window.debug.editor.storage.editorContext.articleRef.current;
				return Math.abs(article.scrollTop - Number(sessionStorage.getItem("gallery-drop-scroll")));
			}),
		)
		.toBeLessThan(2);

editorTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"img.png": Array.from(readFileSync(new URL("./data/img.png", import.meta.url))),
			"clip.webm": Array.from(readFileSync(new URL("../data/clip.webm", import.meta.url))),
			"portrait.webm": Array.from(readFileSync(new URL("../data/clip-vertical.webm", import.meta.url))),
		},
	},
	firstEnter: false,
});

editorTest.describe("Gallery media", () => {
	for (const view of ["mosaic", "carousel"]) {
		editorTest(`centres the video play button in ${view}`, async ({ editor, sharedPage }) => {
			await editor.setMarkdown(
				[
					`<gallery view="${view}">`,
					video("clip.webm", 320, 180),
					image("A"),
					"</gallery>",
					"",
					"After gallery",
				].join("\n\n"),
			);
			const player = sharedPage.getByRole("figure", { name: "Video player: clip.webm", exact: true });
			const play = player.getByRole("button", { name: "Play", exact: true }).first();
			await expect(play).toBeVisible();
			await expect
				.poll(async () => {
					const [picture, button] = await Promise.all([center(player), center(play)]);
					return Math.hypot(picture.x - button.x, picture.y - button.y);
				})
				.toBeLessThan(2);
		});
	}

	editorTest("fits an uploaded portrait video into a carousel slide", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(
			[
				'<gallery view="carousel">',
				video("portrait.webm", 180, 320),
				video("clip.webm", 320, 180),
				"</gallery>",
				"",
				"After gallery",
			].join("\n\n"),
		);
		const player = sharedPage.getByRole("figure", { name: "Video player: portrait.webm", exact: true });
		await expect(player.getByRole("button", { name: "Play", exact: true }).first()).toBeVisible();
		await expect
			.poll(async () => {
				const box = await player.boundingBox();
				return box.width / box.height;
			})
			.toBeCloseTo(9 / 16, 2);
	});

	for (const kind of ["image", "video"]) {
		editorTest(`keeps a new gallery in view after merging a ${kind}`, async ({ editor, sharedPage }) => {
			const source = kind === "image" ? image("Dragged") : video("clip.webm", 320, 180, "40%");
			await editor.setMarkdown([before, source, image("Target"), "After gallery"].join("\n\n"));
			await sharedPage.getByText("After gallery", { exact: true }).scrollIntoViewIfNeeded();
			const target = sharedPage.getByRole("img", { name: "Target", exact: true });
			const dragged =
				kind === "image"
					? sharedPage.getByRole("img", { name: "Dragged", exact: true })
					: sharedPage.getByRole("figure", { name: "Video player: clip.webm", exact: true });
			if (kind === "video")
				await expect
					.poll(() =>
						readVideo(
							videoPlayer(sharedPage, "clip.webm"),
							(video) => video.readyState >= video.HAVE_CURRENT_DATA && !video.seeking,
						),
					)
					.toBe(true);
			const box = await target.boundingBox();
			const sourceBox = await dragged.boundingBox();
			await captureDropScroll(sharedPage);
			await dragged.dragTo(target, {
				sourcePosition: { x: sourceBox.width / 3, y: sourceBox.height / 3 },
				targetPosition: { x: box.width / 2, y: box.height / 2 },
			});
			const gallery = sharedPage.getByRole("figure", { name: "Gallery", exact: true });
			await expect(gallery).toBeVisible();
			await expectScrollPreserved(sharedPage);
		});

		editorTest(`keeps the gallery in view after dropping a ${kind}`, async ({ editor, sharedPage }) => {
			const source = kind === "image" ? image("Dragged") : video("clip.webm", 320, 180, "40%");
			await editor.setMarkdown(
				[
					before,
					"Gallery anchor",
					"<gallery>",
					image("A"),
					image("B"),
					"</gallery>",
					source,
					"After gallery",
				].join("\n\n"),
			);
			const gallery = sharedPage.getByRole("figure", { name: "Gallery", exact: true });
			await gallery.scrollIntoViewIfNeeded();
			const target = gallery.getByRole("img", { name: "B", exact: true });
			await target.scrollIntoViewIfNeeded();
			const dragged =
				kind === "image"
					? sharedPage.getByRole("img", { name: "Dragged", exact: true })
					: sharedPage.getByRole("figure", { name: "Video player: clip.webm", exact: true });
			if (kind === "video")
				await expect
					.poll(() =>
						readVideo(
							videoPlayer(sharedPage, "clip.webm"),
							(video) => video.readyState >= video.HAVE_CURRENT_DATA && !video.seeking,
						),
					)
					.toBe(true);
			const box = await target.boundingBox();
			const sourceBox = await dragged.boundingBox();
			await captureDropScroll(sharedPage);
			await dragged.dragTo(target, {
				sourcePosition: { x: sourceBox.width / 3, y: sourceBox.height / 3 },
				targetPosition: { x: box.width / 2, y: box.height / 2 },
			});
			await expect(gallery.getByRole(kind === "image" ? "img" : "figure")).toHaveCount(kind === "image" ? 3 : 1);
			await expectScrollPreserved(sharedPage);
		});
	}
});
