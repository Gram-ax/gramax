import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { VideoBlockPom } from "@web/pom/video-block.pom";

catalogTest.use({
	isReadOnly: true,
	startUrl: "/-/-/-/-/editor/untitled",
	files: {
		editor: {
			"untitled.md": '---\ntitle: Untitled\n---\n\n<video path="" />\n\nAfter video\n',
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
