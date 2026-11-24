import { extensionOf, isVideoUpload } from "@ext/markdown/elements/video/edit/logic/videoFile";

describe("extensionOf", () => {
	test.each([
		["clip.mp4", "video/mp4", "mp4"],
		["CLIP.MP4", "video/mp4", "mp4"],
		["clip.MKV", "video/x-matroska", "mkv"],
		["clip", "video/quicktime", "mov"],
		["clip", "video/x-flv", "flv"],
		["clip", "video/3gpp", "3gp"],
		["clip", "video/x-ms-asf", ""],
		["clip", "", ""],
	])("%s (%s) → %s", (name, type, extension) => {
		expect(extensionOf({ name, type })).toBe(extension);
	});
});

describe("isVideoUpload", () => {
	test.each([
		["clip.mp4", "video/mp4", true],
		["clip.mov", "video/quicktime", true],
		["clip.webm", "", true],
		["CLIP.WEBM", "", true],
		["clip.mp4", "application/octet-stream", true],
		["clip", "video/x-ms-wmv", true],
		["clip.asf", "video/x-ms-asf", false],
		["clip.m2ts", "video/mp2t", false],
		["clip", "video/x-ms-asf", false],
		["index.ts", "video/mp2t", false],
		["photo.png", "image/png", false],
		["notes", "", false],
		["notes.txt", "", false],
		["archive.zip", "application/octet-stream", false],
	])("%s (%s) → %s", (name, type, expected) => {
		expect(isVideoUpload({ name, type })).toBe(expected);
	});
});
