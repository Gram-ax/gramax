import type { Rotation } from "mediabunny";

// BT.2100 HLG/PQ (ST 2084), BT.2020 → BT.709, highlight roll-off; SDR_WHITE_NITS is fitted to Chrome's HLG rendering.

export type HdrTransfer = "hlg" | "pq";

export const hdrTransferOf = (colorSpace: VideoColorSpaceInit | null | undefined): HdrTransfer | null => {
	const transfer: string | null | undefined = colorSpace?.transfer;
	return transfer === "hlg" || transfer === "pq" ? transfer : null;
};

export type ToneMappedFormat = "NV12" | "I420";

const TONE_MAPPED_FORMATS: (string | null)[] = ["NV12", "I420"] satisfies ToneMappedFormat[];

// Chrome keeps HLG on decoded frames and tone-maps them itself; Safari states them as BT.709 sRGB, still pale.
export const ownToneMappingOf = (
	trackColorSpace: VideoColorSpaceInit | null,
	frame: { colorSpace: VideoColorSpaceInit | null; format: string | null },
): HdrTransfer | null => {
	const transfer = hdrTransferOf(trackColorSpace);
	if (!transfer || hdrTransferOf(frame.colorSpace)) return null;
	return TONE_MAPPED_FORMATS.includes(frame.format) ? transfer : null;
};

const STEPS = 4096;

const tableOf = <T extends Float32Array | Uint8ClampedArray>(table: T, value: (signal: number) => number): T => {
	for (let step = 0; step <= STEPS; step++) table[step] = value(step / STEPS);
	return table;
};

const lookUp = (table: Float32Array | Uint8ClampedArray, signal: number) =>
	table[signal <= 0 ? 0 : signal >= 1 ? STEPS : (signal * STEPS + 0.5) | 0];

const SDR_WHITE_NITS = 350;

const HLG_A = 0.17883277;
const HLG_B = 1 - 4 * HLG_A;
const HLG_C = 0.5 - HLG_A * Math.log(4 * HLG_A);
const HLG_PEAK_NITS = 1000;

const HLG_SCENE = tableOf(new Float32Array(STEPS + 1), (signal) =>
	signal <= 0.5 ? (signal * signal) / 3 : (Math.exp((signal - HLG_C) / HLG_A) + HLG_B) / 12,
);

const HLG_GAIN = tableOf(
	new Float32Array(STEPS + 1),
	(luminance) => luminance ** 0.2 * (HLG_PEAK_NITS / SDR_WHITE_NITS),
);

const PQ_M1 = 2610 / 16384;
const PQ_M2 = (2523 / 4096) * 128;
const PQ_C1 = 3424 / 4096;
const PQ_C2 = (2413 / 4096) * 32;
const PQ_C3 = (2392 / 4096) * 32;

const PQ_DISPLAY = tableOf(new Float32Array(STEPS + 1), (signal) => {
	const power = signal ** (1 / PQ_M2);
	return ((Math.max(power - PQ_C1, 0) / (PQ_C2 - PQ_C3 * power)) ** (1 / PQ_M1) * 10000) / SDR_WHITE_NITS;
});

const SRGB = tableOf(new Uint8ClampedArray(STEPS + 1), (light) =>
	Math.round(255 * (light <= 0.0031308 ? 12.92 * light : 1.055 * light ** (1 / 2.4) - 0.055)),
);

const ROLLOFF_PEAK_SQUARED = 1.5 * 1.5;

export interface YuvFrame {
	format: ToneMappedFormat;
	data: Uint8Array;
	layout: PlaneLayout[];
	width: number;
	height: number;
	fullRange: boolean;
}

interface SrgbTarget {
	rotation: Rotation;
	width: number;
	height: number;
	data: Uint8Array | Uint8ClampedArray;
}

export const hdrToSrgb = (frame: YuvFrame, transfer: HdrTransfer, target: SrgbTarget): void => {
	const { data: src, layout, width, height, fullRange } = frame;
	const { rotation, data: out } = target;
	const interleaved = frame.format === "NV12";
	const [lumaPlane, firstChromaPlane, secondChromaPlane] = layout;
	const yOffset = lumaPlane.offset;
	const yStride = lumaPlane.stride;
	const cbOffset = firstChromaPlane.offset;
	const cStride = firstChromaPlane.stride;
	const crOffset = interleaved ? cbOffset + 1 : secondChromaPlane.offset;
	const yScale = fullRange ? 1 / 255 : 1 / 219;
	const yBias = fullRange ? 0 : 16;
	const cScale = fullRange ? 1 / 255 : 1 / 224;
	const toLight = transfer === "hlg" ? HLG_SCENE : PQ_DISPLAY;
	const hlg = transfer === "hlg";

	const turned = rotation % 180 !== 0;
	const scaleX = (turned ? height : width) / target.width;
	const scaleY = (turned ? width : height) / target.height;
	let o = 0;
	for (let ty = 0; ty < target.height; ty++) {
		const dy = (ty + 0.5) * scaleY - 0.5;
		for (let tx = 0; tx < target.width; tx++) {
			const dx = (tx + 0.5) * scaleX - 0.5;
			let x: number;
			let y: number;
			if (rotation === 0) {
				x = dx;
				y = dy;
			} else if (rotation === 90) {
				x = dy;
				y = height - 1 - dx;
			} else if (rotation === 180) {
				x = width - 1 - dx;
				y = height - 1 - dy;
			} else {
				x = width - 1 - dy;
				y = dx;
			}
			const x0 = Math.min(Math.max(x | 0, 0), width - 2);
			const y0 = Math.min(Math.max(y | 0, 0), height - 2);
			const fx = x - x0;
			const fy = y - y0;
			const p = yOffset + y0 * yStride + x0;
			const luma =
				(src[p] * (1 - fx) + src[p + 1] * fx) * (1 - fy) +
				(src[p + yStride] * (1 - fx) + src[p + yStride + 1] * fx) * fy;
			const chromaX = Math.max(x, 0) >> 1;
			const chromaY = Math.max(y, 0) >> 1;
			const q = chromaY * cStride + (interleaved ? chromaX << 1 : chromaX);
			const yValue = (luma - yBias) * yScale;
			const cb = (src[cbOffset + q] - 128) * cScale;
			const cr = (src[crOffset + q] - 128) * cScale;

			let r = lookUp(toLight, yValue + 1.4746 * cr);
			let g = lookUp(toLight, yValue - 0.16455 * cb - 0.57135 * cr);
			let b = lookUp(toLight, yValue + 1.8814 * cb);
			if (hlg) {
				const gain = lookUp(HLG_GAIN, 0.2627 * r + 0.678 * g + 0.0593 * b);
				r *= gain;
				g *= gain;
				b *= gain;
			}
			const r709 = 1.6605 * r - 0.5876 * g - 0.0728 * b;
			const g709 = -0.1246 * r + 1.1329 * g - 0.0083 * b;
			const b709 = -0.0182 * r - 0.1006 * g + 1.1187 * b;
			const peak = Math.max(r709, g709, b709);
			const rolloff = peak > 0 ? (1 + peak / ROLLOFF_PEAK_SQUARED) / (1 + peak) : 1;
			out[o++] = lookUp(SRGB, r709 * rolloff);
			out[o++] = lookUp(SRGB, g709 * rolloff);
			out[o++] = lookUp(SRGB, b709 * rolloff);
			out[o++] = 255;
		}
	}
};
