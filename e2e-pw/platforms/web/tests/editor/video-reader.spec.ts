import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { VideoBlockPom } from "@web/pom/video-block.pom";
import { VERTICAL } from "@web/utils/videoFiles";

catalogTest.use({
	isReadOnly: true,
	startUrl: "/-/-/-/-/editor/untitled",
	files: {
		editor: {
			"untitled.md": '---\ntitle: Untitled\n---\n\n<video path="" />\n\nAfter video\n',
			"floated.md":
				'---\ntitle: Floated\n---\n\n<video path="./vertical.webm" width="90px" height="160px" title="A long caption under the vertical video" float="right" />\n\nReader text beside the vertical video.\n',
			"vertical.webm": Array.from(VERTICAL),
			"doc-root.yml": "syntax: xml\n",
		},
	},
});

catalogTest.describe("Empty video block for a reader", () => {
	catalogTest("shows the placeholder without the author's instructions or a file button", async ({ sharedPage }) => {
		const videoBlock = new VideoBlockPom(sharedPage);

		await expect(videoBlock.emptyBlock).toBeVisible();
		await expect(sharedPage.getByText("After video", { exact: true })).toBeVisible();
		await expect(sharedPage.getByText(/Video link|Choose file/)).toHaveCount(0);
		await expect(videoBlock.chooseFileButton).toHaveCount(0);
	});
});

catalogTest.describe("Floated video block for a reader", () => {
	catalogTest("floats a vertical video on the right with text beside it", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto("/-/-/-/-/editor/floated");
		const videoBlock = new VideoBlockPom(sharedPage);
		const frame = videoBlock.frame("vertical.webm");
		const text = sharedPage.getByText("Reader text beside the vertical video.", { exact: true });
		await expect(frame).toBeVisible();

		await expect
			.poll(async () => {
				const videoBox = await frame.boundingBox();
				const rect = await text.evaluate((element) => {
					const range = document.createRange();
					range.selectNodeContents(element);
					const box = range.getBoundingClientRect();
					return { left: box.left, right: box.right, top: box.top };
				});
				return Boolean(videoBox && rect.top < videoBox.y + videoBox.height && rect.right <= videoBox.x);
			})
			.toBe(true);
	});
});
