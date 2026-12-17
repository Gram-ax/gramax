import { expect, type Locator, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { videoTest } from "@web/fixtures/video.fixture";
import { VERTICAL } from "@web/utils/videoFiles";
import { readFile } from "@web/utils/workspaceFiles";

videoTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"vertical.webm": Array.from(VERTICAL),
		},
	},
});

const textRect = (locator: Locator) =>
	locator.evaluate((element) => {
		const range = document.createRange();
		range.selectNodeContents(element);
		const rect = range.getBoundingClientRect();
		return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
	});

// The block toolbar slides in after a selection; a click during the slide lands on whatever lies under it.
const clickToolbarButton = async (page: Page, name: string) => {
	const button = page.getByRole("button", { name, exact: true });
	await expect(button).toBeVisible();
	await page.evaluate(() =>
		Promise.all(
			document
				.getAnimations()
				.filter((animation) => animation.timeline instanceof DocumentTimeline)
				.filter((animation) => animation.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY)
				.map((animation) => animation.finished.catch(() => undefined)),
		),
	);
	await button.click();
};

videoTest.describe("Video block float alignment", () => {
	videoTest(
		"aligns a vertical video left, right, and back to center from its toolbar, wrapping text beside it",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown(
				'<video path="./vertical.webm" width="90px" height="160px" />\n\n(*)Text beside the vertical video.',
			);
			const frame = videoBlock.frame("vertical.webm");
			const text = sharedPage.getByText("Text beside the vertical video.", { exact: true });
			await expect(frame).toBeVisible();

			await editor.press("ArrowUp");
			await clickToolbarButton(sharedPage, "Align");
			await sharedPage.getByRole("menuitemradio", { name: "Align to left", exact: true }).click();
			await editor.assertMarkdown(
				'<video path="./vertical.webm" width="90px" height="160px" float="left" />\n\nText beside the vertical video.',
			);
			await expect
				.poll(async () => {
					const videoBox = await frame.boundingBox();
					const rect = await textRect(text);
					return Boolean(
						videoBox && rect.top < videoBox.y + videoBox.height && rect.left >= videoBox.x + videoBox.width,
					);
				})
				.toBe(true);

			await clickToolbarButton(sharedPage, "Align");
			await sharedPage.getByRole("menuitemradio", { name: "Align to right", exact: true }).click();
			await editor.assertMarkdown(
				'<video path="./vertical.webm" width="90px" height="160px" float="right" />\n\nText beside the vertical video.',
			);
			await expect
				.poll(async () => {
					const videoBox = await frame.boundingBox();
					const rect = await textRect(text);
					return Boolean(videoBox && rect.top < videoBox.y + videoBox.height && rect.right <= videoBox.x);
				})
				.toBe(true);

			await clickToolbarButton(sharedPage, "Align");
			await sharedPage.getByRole("menuitemradio", { name: "Align to center", exact: true }).click();
			await editor.assertMarkdown(
				'<video path="./vertical.webm" width="90px" height="160px" />\n\nText beside the vertical video.',
			);
			await expect
				.poll(async () => {
					const videoBox = await frame.boundingBox();
					const rect = await textRect(text);
					return Boolean(videoBox && rect.top >= videoBox.y + videoBox.height);
				})
				.toBe(true);
		},
	);

	videoTest(
		"keeps a floated vertical short video sized to 9/16 with text beside it",
		async ({ editor, sharedPage }) => {
			const embedUrl = "https://www.youtube.com/embed/shortsFloat";
			await sharedPage.route(`${embedUrl}*`, (route) =>
				route.fulfill({ contentType: "text/html", body: "<html><body>short stub</body></html>" }),
			);
			try {
				await editor.setMarkdown(
					'<video path="https://www.youtube.com/shorts/shortsFloat" float="left" />\n\nText beside the short video.',
				);
				const iframe = sharedPage.frameLocator(`iframe[src="${embedUrl}"]`);
				await expect(iframe.getByText("short stub")).toBeVisible();

				const frameBox = await sharedPage
					.getByText("Text beside the short video.", { exact: true })
					.evaluate((element) => {
						const range = document.createRange();
						range.selectNodeContents(element);
						const rect = range.getBoundingClientRect();
						const player = element
							.closest(".ProseMirror")
							?.querySelector("iframe")
							?.getBoundingClientRect();
						return {
							textLeft: rect.left,
							textTop: rect.top,
							playerRight: player?.right ?? 0,
							playerBottom: player?.bottom ?? 0,
							playerWidth: player?.width ?? 0,
							playerHeight: player?.height ?? 0,
						};
					});
				expect(frameBox.playerWidth).toBeGreaterThan(200);
				expect(frameBox.playerWidth / frameBox.playerHeight).toBeCloseTo(9 / 16, 1);
				expect(frameBox.textTop).toBeLessThan(frameBox.playerBottom);
				expect(frameBox.textLeft).toBeGreaterThanOrEqual(frameBox.playerRight);
			} finally {
				await sharedPage.unroute(`${embedUrl}*`);
			}
		},
	);

	videoTest(
		"keeps a floated video aligned across a reload in a legacy catalog",
		async ({ catalogPage, editor, sharedPage, videoBlock }) => {
			await evaluateOnApp(
				catalogPage.raw,
				async () => {
					const app = await window.app!;
					await app.wm
						.current()
						.getFileProvider()
						.write(window.debug.intoPath("editor/doc-root.yml"), "title: Legacy\n");
				},
				undefined,
			);
			await editor.reload();
			await editor.setMarkdown("[video:./vertical.webm:::90px:160px]\n\n(*)Text beside the vertical video.");
			const frame = videoBlock.frame("vertical.webm");
			await expect(frame).toBeVisible();

			await editor.press("ArrowUp");
			await clickToolbarButton(sharedPage, "Align");
			await sharedPage.getByRole("menuitemradio", { name: "Align to left", exact: true }).click();

			await expect
				.poll(() => readFile(sharedPage, "editor/untitled.md"))
				.toContain("[video:./vertical.webm:::90px:160px::left]");

			await editor.reload();
			await expect(videoBlock.frame("vertical.webm")).toBeVisible();
			const rect = await textRect(sharedPage.getByText("Text beside the vertical video.", { exact: true }));
			const videoBox = await videoBlock.frame("vertical.webm").boundingBox();
			expect(rect.top).toBeLessThan(videoBox.y + videoBox.height);
			expect(rect.left).toBeGreaterThanOrEqual(videoBox.x + videoBox.width);
		},
	);
});
