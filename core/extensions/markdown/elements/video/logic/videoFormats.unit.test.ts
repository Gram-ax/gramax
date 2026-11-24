import Path from "@core/FileProvider/Path/Path";
import {
	BROWSER_VIDEO_EXTENSIONS,
	isVideoPath,
	STREAMED_VIDEO_EXTENSIONS,
	videoMime,
} from "@ext/markdown/elements/video/logic/videoFormats";
import { MEDIA_MIMES } from "@ext/media/stream/ticket";

describe("video formats", () => {
	test.each([
		["clip.mp4", true],
		["CLIP.MOV", true],
		["clip.mkv", true],
		["clip.asf", false],
		["clip.ts", false],
		["clip", false],
		["notes.constructor", false],
		["notes.__proto__", false],
	])("%s is a video file: %s", (name, expected) => {
		expect(isVideoPath(new Path(name))).toBe(expected);
	});

	test("every type the stream module issues tickets for has an extension a portal leaves to the stream", () => {
		expect(STREAMED_VIDEO_EXTENSIONS.map(videoMime).sort()).toEqual([...MEDIA_MIMES].sort());
	});

	test("the containers browsers play are the ones a portal streams", () => {
		expect(BROWSER_VIDEO_EXTENSIONS).toEqual(["mp4", "webm"]);
		expect(STREAMED_VIDEO_EXTENSIONS).toEqual(BROWSER_VIDEO_EXTENSIONS);
	});
});
