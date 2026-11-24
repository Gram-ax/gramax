import {
	type HdrTransfer,
	hdrToSrgb,
	hdrTransferOf,
	ownToneMappingOf,
	type ToneMappedFormat,
} from "@ext/markdown/elements/video/edit/logic/media/hdrToSdr";
import {
	convertedSizeOf,
	losesPictureOrSound,
} from "@ext/markdown/elements/video/edit/logic/media/videoConversionSupport";
import type { VideoProbe } from "@ext/markdown/elements/video/edit/logic/media/videoPlan";
import type { VideoSize } from "@ext/markdown/elements/video/logic/videoSize";
import {
	ALL_FORMATS,
	BlobSource,
	BufferTarget,
	Conversion,
	type ConversionOptions,
	type ConversionVideoOptions,
	Input,
	type InputFormat,
	type InputVideoTrack,
	MatroskaInputFormat,
	Mp4InputFormat,
	Mp4OutputFormat,
	Output,
	QUALITY_MEDIUM,
	QuickTimeInputFormat,
	type Rotation,
	VideoSample,
	VideoSampleSink,
	WebMInputFormat,
} from "mediabunny";

const containerOf = (format: InputFormat): VideoProbe["container"] => {
	if (format instanceof Mp4InputFormat) return "mp4";
	if (format instanceof QuickTimeInputFormat) return "mov";
	if (format instanceof WebMInputFormat) return "webm";
	if (format instanceof MatroskaInputFormat) return "mkv";
	return "other";
};

const openInput = (file: Blob) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });

const readProbe = async (input: Input): Promise<VideoProbe | null> => {
	const track = await input.getPrimaryVideoTrack();
	if (!track) return null;
	return {
		container: containerOf(await input.getFormat()),
		videoCodec: await track.getCodec(),
		size: { width: await track.getDisplayWidth(), height: await track.getDisplayHeight() },
		decoderConfig: await track.getDecoderConfig(),
	};
};

export const probeVideo = async (file: Blob): Promise<VideoProbe | null> => {
	const input = openInput(file);
	try {
		return await readProbe(input);
	} finally {
		input.dispose();
	}
};

const mp4NameOf = (file: File) => `${file.name.replace(/\.[^.]*$/, "")}.mp4`;

const toMp4 = async (
	file: File,
	optionsFor: (input: Input) => Promise<Pick<ConversionOptions, "video" | "copy">>,
	onProgress?: (progress: number) => void,
): Promise<File | null> => {
	const input = openInput(file);
	try {
		const options = await optionsFor(input);
		const output = new Output({
			format: new Mp4OutputFormat({ fastStart: "in-memory" }),
			target: new BufferTarget(),
		});
		const conversion = await Conversion.init({ input, output, ...options, showWarnings: false });
		const discarded = conversion.discardedTracks.map(({ track }) => track.type);
		if (!conversion.isValid || losesPictureOrSound(discarded)) return null;
		conversion.onProgress = onProgress;
		await conversion.execute();
		return new File([output.target.buffer], mp4NameOf(file), { type: "video/mp4" });
	} finally {
		input.dispose();
	}
};

export const remuxToMp4 = (file: File): Promise<File | null> => toMp4(file, async () => ({ copy: { mode: "forced" } }));

const H264: ConversionVideoOptions = { codec: "avc", quality: QUALITY_MEDIUM };

const reachesProcessAsDecoded = async (track: InputVideoTrack) =>
	(await track.getSquarePixelWidth()) === (await track.getCodedWidth()) &&
	(await track.getSquarePixelHeight()) === (await track.getCodedHeight()) &&
	!(await track.getFlip());

const ownToneMappingOfFirstFrame = async (track: InputVideoTrack, colorSpace: VideoColorSpaceInit) => {
	const frame = await new VideoSampleSink(track).getSample(await track.getFirstTimestamp());
	if (!frame) return null;
	try {
		return ownToneMappingOf(colorSpace, frame);
	} finally {
		frame.close();
	}
};

const SRGB: VideoColorSpaceInit = { primaries: "bt709", transfer: "iec61966-2-1", matrix: "rgb", fullRange: true };

const toneMappedFrames = (transfer: HdrTransfer, rotation: Rotation, size: VideoSize) => {
	const rgba = new Uint8Array(size.width * size.height * 4);
	let planes = new Uint8Array(0);
	return async (sample: VideoSample) => {
		if (sample.format !== "NV12" && sample.format !== "I420")
			throw new Error(`An HDR frame in ${sample.format} cannot be tone-mapped`);
		if (planes.byteLength < sample.allocationSize()) planes = new Uint8Array(sample.allocationSize());
		const frame = {
			format: sample.format satisfies ToneMappedFormat,
			data: planes,
			layout: await sample.copyTo(planes),
			width: sample.visibleRect.width,
			height: sample.visibleRect.height,
			fullRange: !!sample.colorSpace.fullRange,
		};
		hdrToSrgb(frame, transfer, { rotation, ...size, data: rgba });
		const { timestamp, duration } = sample;
		return new VideoSample(rgba, {
			format: "RGBA",
			codedWidth: size.width,
			codedHeight: size.height,
			timestamp,
			duration,
			colorSpace: SRGB,
		});
	};
};

// Mediabunny draws Safari's HDR frames as SDR and encodes Chrome's as an HLG H.264 that many players show wrong.
const hdrVideoOf = async (track: InputVideoTrack, size: VideoSize): Promise<ConversionVideoOptions | null> => {
	const colorSpace = await track.getColorSpace();
	if (!hdrTransferOf(colorSpace) || !(await reachesProcessAsDecoded(track))) return null;
	const rotation = await track.getRotation();
	const ownToneMapping = await ownToneMappingOfFirstFrame(track, colorSpace);
	return {
		rotate: ((360 - rotation) % 360) as Rotation,
		processedWidth: size.width,
		processedHeight: size.height,
		process: ownToneMapping
			? toneMappedFrames(ownToneMapping, rotation, size)
			: (sample) => sample.transform({ ...size, fit: "fill" }),
	};
};

const h264OptionsFor = async (input: Input): Promise<Pick<ConversionOptions, "video">> => {
	const track = await input.getPrimaryVideoTrack();
	if (!track) return { video: H264 };
	const size = { width: await track.getDisplayWidth(), height: await track.getDisplayHeight() };
	const smaller = convertedSizeOf(size);
	const hdr = await hdrVideoOf(track, smaller ?? size);
	if (hdr) return { video: { ...H264, ...hdr } };
	if (!smaller) return { video: H264 };
	return { video: { ...H264, ...smaller, fit: "fill" } };
};

export const convertToH264 = (file: File, onProgress: (progress: number) => void): Promise<File | null> =>
	toMp4(file, h264OptionsFor, onProgress);
