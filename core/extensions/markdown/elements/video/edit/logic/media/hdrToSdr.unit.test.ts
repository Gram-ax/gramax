import {
	type HdrTransfer,
	hdrToSrgb,
	hdrTransferOf,
	ownToneMappingOf,
	type YuvFrame,
} from "@ext/markdown/elements/video/edit/logic/media/hdrToSdr";
import type { Rotation } from "mediabunny";

const colorSpace = (init: Record<string, string | boolean>) => init as VideoColorSpaceInit;
const HLG = colorSpace({ primaries: "bt2020", transfer: "hlg", matrix: "bt2020-ncl", fullRange: false });
const PQ = colorSpace({ ...HLG, transfer: "pq" });
const SRGB: VideoColorSpaceInit = { primaries: "bt709", transfer: "iec61966-2-1", matrix: "bt709", fullRange: true };

describe("hdrTransferOf", () => {
	test.each([
		["HLG", HLG, "hlg"],
		["PQ", PQ, "pq"],
		["sRGB", SRGB, null],
		["BT.709", { primaries: "bt709", transfer: "bt709", matrix: "bt709" }, null],
		[
			"BT.2020 in an SDR transfer",
			colorSpace({ primaries: "bt2020", transfer: "bt709", matrix: "bt2020-ncl" }),
			null,
		],
		["no transfer stated", {}, null],
		["no color space", null, null],
	] as [string, VideoColorSpaceInit | null, HdrTransfer | null][])("%s → %s", (_, colorSpace, transfer) => {
		expect(hdrTransferOf(colorSpace)).toBe(transfer);
	});
});

describe("ownToneMappingOf", () => {
	test("an HLG track whose frames the decoder states as sRGB, as Safari does", () => {
		expect(ownToneMappingOf(HLG, { colorSpace: SRGB, format: "NV12" })).toBe("hlg");
	});

	test("a PQ track decoded the same way", () => {
		expect(ownToneMappingOf(PQ, { colorSpace: SRGB, format: "I420" })).toBe("pq");
	});

	test("frames that keep the HLG of their track are the browser's to render, as Chrome does", () => {
		expect(ownToneMappingOf(HLG, { colorSpace: HLG, format: null })).toBeNull();
		expect(ownToneMappingOf(HLG, { colorSpace: HLG, format: "NV12" })).toBeNull();
	});

	test("an SDR track is left alone", () => {
		expect(ownToneMappingOf(SRGB, { colorSpace: SRGB, format: "NV12" })).toBeNull();
		expect(ownToneMappingOf(null, { colorSpace: SRGB, format: "NV12" })).toBeNull();
	});

	test.each([null, "I420P10", "RGBA", "BGRA"])("frames in %s cannot be read here", (format) => {
		expect(ownToneMappingOf(HLG, { colorSpace: SRGB, format })).toBeNull();
	});
});

const nv12 = (width: number, height: number, luma: number[], cb = 128, cr = 128, fullRange = true): YuvFrame => {
	const data = new Uint8Array((width * height * 3) / 2);
	data.set(luma);
	for (let i = width * height; i < data.length; i += 2) {
		data[i] = cb;
		data[i + 1] = cr;
	}
	const layout = [
		{ offset: 0, stride: width },
		{ offset: width * height, stride: width },
	];
	return { format: "NV12", data, layout, width, height, fullRange };
};

const toSrgb = (frame: YuvFrame, transfer: HdrTransfer, rotation: Rotation, width: number, height: number) => {
	const data = new Uint8ClampedArray(width * height * 4);
	hdrToSrgb(frame, transfer, { rotation, width, height, data });
	return data;
};

const pixelOf = (y: number, cb: number, cr: number, fullRange: boolean, transfer: HdrTransfer = "hlg") => [
	...toSrgb(nv12(4, 4, new Array(16).fill(y), cb, cr, fullRange), transfer, 0, 2, 2).slice(0, 4),
];

const expectNear = (actual: number[], expected: number[]) => {
	actual.forEach((value, index) => {
		expect(Math.abs(value - expected[index])).toBeLessThanOrEqual(2);
	});
};

describe("hdrToSrgb", () => {
	test.each([
		[110, 128, 127, true, [85, 88, 87]],
		[38, 129, 129, true, [24, 21, 23]],
		[133, 93, 185, true, [249, 30, 34]],
		[188, 124, 130, true, [183, 173, 162]],
		[16, 128, 128, false, [0, 0, 0]],
		[180, 128, 128, false, [180, 180, 180]],
		[235, 128, 128, false, [255, 255, 255]],
		[120, 90, 200, false, [255, 0, 0]],
		[150, 180, 100, false, [0, 125, 255]],
	])("HLG Y'CbCr %i %i %i (full range: %s) → sRGB %o", (y, cb, cr, fullRange, rgb) => {
		const pixel = pixelOf(y, cb, cr, fullRange);

		expectNear(pixel.slice(0, 3), rgb);
		expect(pixel[3]).toBe(255);
	});

	test("PQ black is black and its peak is white", () => {
		expect(pixelOf(16, 128, 128, false, "pq").slice(0, 3)).toEqual([0, 0, 0]);
		expect(pixelOf(235, 128, 128, false, "pq").slice(0, 3)).toEqual([255, 255, 255]);
	});

	test("PQ's reference white, 203 nits, comes out as HLG's does", () => {
		const pq = pixelOf(Math.round(16 + 0.58 * 219), 128, 128, false, "pq");
		const hlg = pixelOf(Math.round(16 + 0.75 * 219), 128, 128, false, "hlg");

		expectNear(pq, hlg);
	});

	const ramp = nv12(4, 2, [40, 65, 90, 115, 140, 165, 190, 215]);
	const lumaOf = (rgba: Uint8ClampedArray) => rgba.filter((_, index) => index % 4 === 0);

	test.each([
		[0, 4, 2, [24, 47, 70, 92, 114, 143, 179, 224]],
		[90, 2, 4, [114, 24, 143, 47, 179, 70, 224, 92]],
		[180, 4, 2, [224, 179, 143, 114, 92, 70, 47, 24]],
		[270, 2, 4, [92, 224, 70, 179, 47, 143, 24, 114]],
	] as [Rotation, number, number, number[]][])("turns the frame %i° clockwise", (rotation, width, height, red) => {
		expectNear([...lumaOf(toSrgb(ramp, "hlg", rotation, width, height))], red);
	});

	test("scales the frame down on the way, averaging the pixels it halves", () => {
		const halved = toSrgb(nv12(4, 2, [40, 40, 90, 90, 140, 140, 190, 190]), "hlg", 0, 2, 1);

		expectNear([...halved], [...pixelOf(90, 128, 128, true), ...pixelOf(140, 128, 128, true)]);
	});

	test("reads I420 as NV12, the two chroma planes apart", () => {
		const data = new Uint8Array(4 * 4 + 2 * 2 * 2);
		data.fill(133, 0, 16);
		data.fill(93, 16, 20);
		data.fill(185, 20, 24);
		const layout = [
			{ offset: 0, stride: 4 },
			{ offset: 16, stride: 2 },
			{ offset: 20, stride: 2 },
		];
		const i420 = toSrgb({ format: "I420", data, layout, width: 4, height: 4, fullRange: true }, "hlg", 0, 2, 2);

		expectNear([...i420.slice(0, 3)], [249, 30, 34]);
	});
});
