import { withWebmDuration } from "./webmDuration";

const EBML_HEADER = [0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01];
const SEGMENT_UNKNOWN_SIZE = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
const TIMECODE_SCALE_MS = [0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40];
const CLUSTER = [0x1f, 0x43, 0xb6, 0x75, 0x83, 0xe7, 0x81, 0x00];

const info = (data: number[]) => [0x15, 0x49, 0xa9, 0x66, 0x80 | data.length, ...data];

const float64 = (value: number) => {
	const view = new DataView(new ArrayBuffer(8));
	view.setFloat64(0, value);
	return Array.from(new Uint8Array(view.buffer));
};

const recorderOutput = (infoData: number[]) =>
	new Uint8Array([...EBML_HEADER, ...SEGMENT_UNKNOWN_SIZE, ...info(infoData), ...CLUSTER]);

describe("withWebmDuration", () => {
	it("writes the duration into the segment info that MediaRecorder leaves without one", () => {
		const duration = [0x44, 0x89, 0x88, ...float64(3500)];

		const patched = withWebmDuration(recorderOutput(TIMECODE_SCALE_MS), 3.5);

		expect(Array.from(patched ?? [])).toEqual([
			...EBML_HEADER,
			...SEGMENT_UNKNOWN_SIZE,
			0x15,
			0x49,
			0xa9,
			0x66,
			0x01,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			TIMECODE_SCALE_MS.length + duration.length,
			...TIMECODE_SCALE_MS,
			...duration,
			...CLUSTER,
		]);
	});

	it("keeps a file that already has a duration", () => {
		const withDuration = [...TIMECODE_SCALE_MS, 0x44, 0x89, 0x88, ...float64(1000)];
		expect(withWebmDuration(recorderOutput(withDuration), 3.5)).toBeNull();
	});

	it("keeps a file it cannot parse", () => {
		expect(withWebmDuration(new Uint8Array([0x00, 0x01, 0x02]), 3.5)).toBeNull();
	});
});
