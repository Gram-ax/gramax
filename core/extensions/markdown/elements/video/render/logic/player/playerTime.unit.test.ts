import {
	bufferedEnd,
	clampTime,
	formatVideoTime,
	seekBy,
	timeAtPointer,
} from "@ext/markdown/elements/video/render/logic/player/playerTime";

const ranges = (...spans: [number, number][]) => ({
	length: spans.length,
	start: (index: number) => spans[index][0],
	end: (index: number) => spans[index][1],
});

describe("formatVideoTime", () => {
	test.each([
		[0, 195, "0:00"],
		[42.9, 195, "0:42"],
		[195, 195, "3:15"],
		[605, 605, "10:05"],
		[42, 3725, "0:00:42"],
		[3725, 3725, "1:02:05"],
	])("%s s of a %s s video reads %s", (seconds, total, expected) => {
		expect(formatVideoTime(seconds, total)).toBe(expected);
	});

	test("a duration the video does not know yet reads as zero", () => {
		expect(formatVideoTime(Number.NaN)).toBe("0:00");
	});

	test("a stream without an end shows hours", () => {
		expect(formatVideoTime(65, Number.POSITIVE_INFINITY)).toBe("0:01:05");
	});
});

describe("seeking", () => {
	test("a step does not leave the video", () => {
		expect(seekBy(3, -5, 60)).toBe(0);
		expect(seekBy(58, 5, 60)).toBe(60);
		expect(seekBy(20, 5, 60)).toBe(25);
	});

	test("without a known duration only the start bounds a step", () => {
		expect(clampTime(500, Number.NaN)).toBe(500);
		expect(clampTime(-1, Number.NaN)).toBe(0);
	});

	test("the pointer maps onto the track, clamped to its ends", () => {
		const track = { left: 100, width: 400 };
		expect(timeAtPointer(300, track, 60)).toBe(30);
		expect(timeAtPointer(50, track, 60)).toBe(0);
		expect(timeAtPointer(900, track, 60)).toBe(60);
	});

	test("a track not laid out yet or a video without a duration gives the start", () => {
		expect(timeAtPointer(300, { left: 0, width: 0 }, 60)).toBe(0);
		expect(timeAtPointer(300, { left: 0, width: 400 }, Number.NaN)).toBe(0);
	});
});

describe("bufferedEnd", () => {
	test("is the end of the stretch the playhead is in", () => {
		expect(bufferedEnd(ranges([0, 12], [30, 45]), 5)).toBe(12);
		expect(bufferedEnd(ranges([0, 12], [30, 45]), 31)).toBe(45);
	});

	test("takes a playhead a hair before its stretch, as after a seek", () => {
		expect(bufferedEnd(ranges([30, 45]), 29.8)).toBe(45);
	});

	test("is the playhead itself when nothing ahead of it is loaded", () => {
		expect(bufferedEnd(ranges([0, 12]), 20)).toBe(20);
		expect(bufferedEnd(ranges(), 0)).toBe(0);
	});
});
