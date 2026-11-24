import { expect } from "@playwright/test";
import { readVideo } from "@utils/videoPlayer";
import { videoTest } from "@web/fixtures/video.fixture";
import { WEBM } from "@web/utils/videoFiles";
import { filesUnder } from "@web/utils/workspaceFiles";

videoTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			".gramax": {
				fragments: { "present.md": '---\ntitle: Present\n---\n\n<video path="" />\n\nAfter video\n' },
			},
		},
	},
});

videoTest.describe("Video block file in a fragment", () => {
	videoTest(
		"a file chosen in the fragment's editor is saved with the fragment and plays there",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.clickToolbar("semiBlocks");
			await sharedPage.getByTestId("fragments-menu").hover();
			await sharedPage.getByTestId("manage-fragments").click();
			await sharedPage.getByTestId("fragment-row").filter({ hasText: "Present" }).click();
			await expect(editor.body).toBeHidden();
			await editor.editable.getByText("After video", { exact: true }).click();
			await editor.press("Home ArrowUp");

			await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: WEBM });

			const videoFiles = async () =>
				(await filesUnder(sharedPage, "editor")).filter((file) => file.endsWith(".webm"));
			await expect
				.poll(videoFiles)
				.toEqual([expect.stringMatching(/^editor\/\.gramax\/fragments\/[^/]+\.webm$/)]);
			const [saved] = await videoFiles();
			const player = videoBlock.player(saved.split("/").at(-1));
			await expect.poll(() => readVideo(player, (element) => element.readyState >= 2)).toBe(true);
		},
	);
});
