import { planVideo, type VideoProbe } from "@ext/markdown/elements/video/edit/logic/media/videoPlan";

const probe = (container: VideoProbe["container"], videoCodec: VideoProbe["videoCodec"]): VideoProbe => ({
	container,
	videoCodec,
	size: { width: 1920, height: 1080 },
	decoderConfig: null,
});

describe("planVideo", () => {
	test.each([
		["MP4", probe("mp4", "avc"), "mp4"],
		["WebM", probe("webm", "vp9"), "webm"],
		["WebM", probe("webm", "vp8"), "webm"],
	])("a %s in a codec every browser plays is saved as it is", (_, read, extension) => {
		expect(planVideo(read, "mov")).toEqual({ problem: null, extension, remux: false });
	});

	test.each([
		["MOV", probe("mov", "avc"), "mov"],
		["Matroska", probe("mkv", "avc"), "mkv"],
	])("a %s in a codec every browser plays has its streams moved into an MP4", (_, read, extension) => {
		expect(planVideo(read, extension)).toEqual({ problem: null, extension, remux: true });
	});

	test("a MOV in H.265 is a problem and still goes into an MP4", () => {
		expect(planVideo(probe("mov", "hevc"), "mov")).toEqual({ problem: "hevc", extension: "mov", remux: true });
	});

	test.each([
		["H.265", "hevc", "hevc"],
		["AV1", "av1", "av1"],
		["ProRes", "prores", "prores"],
		["a codec Mediabunny does not know", null, "unknown"],
	] as const)("a video in %s is a problem", (_, videoCodec, problem) => {
		expect(planVideo(probe("mp4", videoCodec), "mp4").problem).toBe(problem);
	});

	test("the extension follows the content for a browser's container, the name for another", () => {
		expect(planVideo(probe("mp4", "avc"), "mov").extension).toBe("mp4");
		expect(planVideo(probe("other", "avc"), "ts").extension).toBe("ts");
	});

	test("a file with no video keeps the extension of its name", () => {
		expect(planVideo(null, "avi")).toEqual({ problem: "no-video", extension: "avi", remux: false });
	});
});
