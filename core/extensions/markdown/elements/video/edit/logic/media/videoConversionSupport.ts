import type { VideoProbe } from "@ext/markdown/elements/video/edit/logic/media/videoPlan";
import type { VideoSize } from "@ext/markdown/elements/video/logic/videoSize";

export type VideoConversionBlock = "no-webcodecs" | "no-decoder" | "no-encoder" | "unavailable";

export const losesPictureOrSound = (discardedTrackTypes: string[]): boolean =>
	discardedTrackTypes.some((type) => type === "video" || type === "audio");

const MAX_CONVERTED_SIDE = 1920;

export const convertedSizeOf = (size: VideoSize): VideoSize | null => {
	const scale = Math.min(1, MAX_CONVERTED_SIDE / Math.max(size.width, size.height));
	const even = (side: number) => Math.max(2, Math.round((side * scale) / 2) * 2);
	const converted = { width: even(size.width), height: even(size.height) };
	return converted.width === size.width && converted.height === size.height ? null : converted;
};

const AVC_LEVELS: [maxMacroblocks: number, level: number][] = [
	[3600, 31],
	[5120, 32],
	[8192, 42],
	[36864, 52],
	[139264, 62],
];

const avcCodecFor = ({ width, height }: VideoSize): string | null => {
	const macroblocks = Math.ceil(width / 16) * Math.ceil(height / 16);
	const level = AVC_LEVELS.find(([maxMacroblocks]) => macroblocks <= maxMacroblocks);
	return level ? `avc1.6400${level[1].toString(16)}` : null;
};

const isSupported = async (check: () => Promise<{ supported?: boolean }>) => {
	try {
		return !!(await check()).supported;
	} catch {
		return false;
	}
};

export const probeConversionSupport = async ({
	decoderConfig,
	size,
}: VideoProbe): Promise<VideoConversionBlock | null> => {
	if (typeof VideoDecoder === "undefined" || typeof VideoEncoder === "undefined") return "no-webcodecs";
	if (!decoderConfig || !(await isSupported(() => VideoDecoder.isConfigSupported(decoderConfig))))
		return "no-decoder";
	const converted = convertedSizeOf(size) ?? size;
	const codec = avcCodecFor(converted);
	const encodes = codec && (await isSupported(() => VideoEncoder.isConfigSupported({ codec, ...converted })));
	return encodes ? null : "no-encoder";
};
