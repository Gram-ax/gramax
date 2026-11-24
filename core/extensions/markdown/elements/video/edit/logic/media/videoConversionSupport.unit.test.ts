import {
	convertedSizeOf,
	losesPictureOrSound,
	probeConversionSupport,
} from "@ext/markdown/elements/video/edit/logic/media/videoConversionSupport";
import type { VideoProbe } from "@ext/markdown/elements/video/edit/logic/media/videoPlan";

const hevc: VideoProbe = {
	container: "mov",
	videoCodec: "hevc",
	size: { width: 1080, height: 1920 },
	decoderConfig: { codec: "hvc1.2.4.L123.B0", codedWidth: 1920, codedHeight: 1080 },
};

const answering = (supported: boolean | Error) =>
	jest.fn(() => (supported instanceof Error ? Promise.reject(supported) : Promise.resolve({ supported })));

const setWebCodecs = (decoder: ReturnType<typeof answering> | null, encoder: ReturnType<typeof answering> | null) => {
	Object.assign(globalThis, {
		VideoDecoder: decoder && { isConfigSupported: decoder },
		VideoEncoder: encoder && { isConfigSupported: encoder },
	});
	if (!decoder) delete (globalThis as { VideoDecoder?: unknown }).VideoDecoder;
	if (!encoder) delete (globalThis as { VideoEncoder?: unknown }).VideoEncoder;
};

afterEach(() => setWebCodecs(null, null));

describe("the encoder is asked about H.264", () => {
	test.each([
		[{ width: 1280, height: 720 }, "avc1.64001f"],
		[{ width: 1920, height: 1080 }, "avc1.64002a"],
		[{ width: 1080, height: 1920 }, "avc1.64002a"],
	])("for %o at %s, the level of that size", async (size, codec) => {
		const encoder = answering(true);
		setWebCodecs(answering(true), encoder);

		await probeConversionSupport({ ...hevc, size });

		expect(encoder).toHaveBeenCalledWith({ codec, ...size });
	});
});

describe("convertedSizeOf", () => {
	test.each([
		["a 4K landscape frame", { width: 3840, height: 2160 }, { width: 1920, height: 1080 }],
		["a 4K phone video turned upright", { width: 2160, height: 3840 }, { width: 1080, height: 1920 }],
		["a DCI 4K frame, in even pixels", { width: 4096, height: 2160 }, { width: 1920, height: 1012 }],
		["a 2.7K frame", { width: 2704, height: 1520 }, { width: 1920, height: 1080 }],
	])("%s comes down to 1920 on its long side", (_, size, converted) => {
		expect(convertedSizeOf(size)).toEqual(converted);
	});

	test.each([
		["a 1080p frame", { width: 1920, height: 1080 }],
		["an upright 1080p frame", { width: 1080, height: 1920 }],
		["a small frame", { width: 64, height: 36 }],
	])("%s needs no other size", (_, size) => {
		expect(convertedSizeOf(size)).toBeNull();
	});

	test.each([
		["a 480p frame", { width: 853, height: 480 }, { width: 854, height: 480 }],
		["a small frame", { width: 641, height: 359 }, { width: 642, height: 360 }],
		["a 1080p frame", { width: 1919, height: 1081 }, { width: 1920, height: 1082 }],
	])("%s in odd pixels comes to even ones, as H.264 wants them", (_, size, converted) => {
		expect(convertedSizeOf(size)).toEqual(converted);
	});
});

describe("probeConversionSupport", () => {
	test("asks the encoder about the size the video comes down to, at the level of that size", async () => {
		const encoder = answering(true);
		setWebCodecs(answering(true), encoder);

		expect(await probeConversionSupport({ ...hevc, size: { width: 2160, height: 3840 } })).toBeNull();
		expect(encoder).toHaveBeenCalledWith({ codec: "avc1.64002a", width: 1080, height: 1920 });
	});

	test("without WebCodecs, as in some builds of WebKitGTK", async () => {
		expect(await probeConversionSupport(hevc)).toBe("no-webcodecs");
	});

	test("with a decoder but no encoder", async () => {
		setWebCodecs(answering(true), null);

		expect(await probeConversionSupport(hevc)).toBe("no-webcodecs");
	});

	test.each([
		["decode the video", answering(false), answering(true), "no-decoder"],
		["take the decoder's config", answering(new TypeError("bad config")), answering(true), "no-decoder"],
		["encode H.264 at the frame's size", answering(true), answering(false), "no-encoder"],
	])("when the browser does not %s", async (_, decoder, encoder, block) => {
		setWebCodecs(decoder, encoder);

		expect(await probeConversionSupport(hevc)).toBe(block);
	});

	test("when the file gives no decoder config", async () => {
		setWebCodecs(answering(true), answering(true));

		expect(await probeConversionSupport({ ...hevc, decoderConfig: null })).toBe("no-decoder");
	});
});

describe("losesPictureOrSound", () => {
	test.each([
		["nothing left out", [], false],
		["a camera metadata track left out", ["data"], false],
		["the picture left out", ["video"], true],
		["the sound left out beside a metadata track", ["data", "audio"], true],
	])("%s: %s", (_, discarded, loses) => {
		expect(losesPictureOrSound(discarded)).toBe(loses);
	});
});
