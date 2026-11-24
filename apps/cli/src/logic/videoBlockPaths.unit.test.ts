import Path from "@core/FileProvider/Path/Path";
import { videoOnlyFiles } from "./videoBlockPaths";

const article = (files: string[], videos: string[] = []) => ({
	files: files.map((file) => new Path(file)),
	videos: new Set(videos),
});

describe("videoOnlyFiles", () => {
	test("a file one article shows as a video and another links to is not a video file of the catalog", () => {
		const shown = article(["docs/demo.mp4", "docs/clip.mp4"], ["docs/demo.mp4", "docs/clip.mp4"]);
		const linked = article(["docs/demo.mp4"]);

		expect(videoOnlyFiles([shown, linked])).toEqual(new Set(["docs/clip.mp4"]));
		expect(videoOnlyFiles([linked, shown])).toEqual(new Set(["docs/clip.mp4"]));
	});
});
