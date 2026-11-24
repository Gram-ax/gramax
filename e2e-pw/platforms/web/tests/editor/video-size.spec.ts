import { mkdtempSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "@playwright/test";
import { videoTest } from "@web/fixtures/video.fixture";
import { MP4 } from "@web/utils/videoFiles";
import { fileExists } from "@web/utils/workspaceFiles";

const test = videoTest.extend<{ largeFiles: string }>({
	// Outside the test's output: a red run uploads that folder, and these files are hundreds of megabytes of zeros.
	// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the object-destructuring form even with no fixtures used
	largeFiles: async ({}, use) => {
		const dir = mkdtempSync(join(tmpdir(), "gx-e2e-video-size-"));
		try {
			await use(dir);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	},
});

const OVER_LIMIT_BYTES = 520 * 1024 ** 2;

/** A valid MP4 of `bytes` on disk: the clip and a `free` box whose zeros, a sparse hole, fill the rest. */
const writeMp4Of = (path: string, bytes: number) => {
	const free = Buffer.alloc(8);
	free.writeUInt32BE(bytes - MP4.byteLength);
	free.write("free", 4, "latin1");
	writeFileSync(path, Buffer.concat([MP4, free]));
	truncateSync(path, bytes);
};

test.describe("Video file size", () => {
	test("a video over 500 MB is turned away in the web app before it is saved", async ({
		editor,
		sharedPage,
		videoBlock,
		largeFiles,
	}) => {
		const path = join(largeFiles, "huge.mp4");
		writeMp4Of(path, OVER_LIMIT_BYTES);
		await videoBlock.selectEmpty(editor);

		await videoBlock.chooseFile(path);

		const alert = sharedPage.getByRole("alertdialog");
		await expect(alert.getByText("The file is larger than 500 MB", { exact: true })).toBeVisible();
		await alert.getByRole("button", { name: "Okay", exact: true }).click();
		await expect(alert).toHaveCount(0);
		await expect(videoBlock.uploading("huge.mp4")).toHaveCount(0);
		await editor.assertMarkdown("<video />\n\nAfter video");
		expect(await fileExists(sharedPage, "editor/untitled.mp4")).toBe(false);
	});
});
