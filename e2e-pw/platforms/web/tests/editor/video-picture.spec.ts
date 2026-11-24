import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { videoTest } from "@web/fixtures/video.fixture";
import { MP4_FILE, transferFiles } from "@web/utils/videoFiles";

const PICTURE = readFileSync(new URL("./content-block/data/img.png", import.meta.url));

videoTest.use({
	files: {
		editor: { "untitled.md": "", "doc-root.yml": "syntax: xml\n", "img.png": Array.from(PICTURE) },
	},
});

videoTest.describe("Video files placed next to pictures", () => {
	videoTest("a picture and a video pasted together are both inserted", async ({ editor }) => {
		await editor.setMarkdown("Before\n\nAfter(*)");

		await transferFiles(editor.proseMirror, "paste", [
			{ name: "picture.png", type: "image/png", bytes: PICTURE },
			MP4_FILE,
		]);

		await editor.assertMarkdownContains('<video path="./untitled.mp4" width="160px" height="90px" />');
		// Named after the article, in the format the image-compression setting picks.
		await editor.assertMarkdownContains(/!\[\]\(\.\/untitled\.[a-z]+\)\{width=50px height=50px\}/);
	});

	videoTest(
		"a video pasted on a selected inline picture goes after its paragraph, not at the end",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown("Before ![Inline picture](./img.png){width=20px height=20px} after\n\nEnd");
			await sharedPage.getByRole("img", { name: "Inline picture", exact: true }).click();

			await transferFiles(editor.proseMirror, "paste", [MP4_FILE]);

			await editor.assertMarkdownContains(
				'after\n\n<video path="./untitled.mp4" width="160px" height="90px" />\n\nEnd',
			);
			await expect(sharedPage.getByRole("img", { name: "Inline picture", exact: true })).toBeVisible();
		},
	);
});
