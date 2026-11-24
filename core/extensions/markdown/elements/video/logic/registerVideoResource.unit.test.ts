import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";

describe("isCatalogVideoPath", () => {
	it.each([
		"./clip.mp4",
		"../media/clip.mp4",
		"clip.mp4",
		"clip.webm",
		"media/clip.webm",
		"v1.2/clip.MP4",
		"./clip.mov",
		"./clip.mkv",
		"node.js/demo.mp4",
		"release.notes/clip.mp4",
		"www.mp4",
		"example.com/clip.mp4",
	])("treats %s as a catalog file", (path) => {
		expect(isCatalogVideoPath(path)).toBe(true);
	});

	it.each([
		"https://youtu.be/abc",
		"http://host/clip.mp4",
		"blob:https://host/123",
		"/clip.mp4",
		"//cdn.example/clip.mp4",
		"youtube.com/watch?v=abc",
		"youtu.be/abc",
		"www.youtube.com",
		"drive.google.com/file/d/abc/view",
		"rutube.ru/video/abc/",
		"",
		undefined,
	])("treats %s as an external link", (path) => {
		expect(isCatalogVideoPath(path)).toBe(false);
	});

	it.each([".", "./", "..", "../", "video", "./media/", "../other.md", "./clip.mp4/", ".mp4"])(
		"does not take %s for a video file of the catalog",
		(path) => {
			expect(isCatalogVideoPath(path)).toBe(false);
		},
	);
});
