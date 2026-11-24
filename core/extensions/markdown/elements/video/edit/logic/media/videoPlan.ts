import { BROWSER_VIDEO_EXTENSIONS } from "@ext/markdown/elements/video/logic/videoFormats";
import type { VideoSize } from "@ext/markdown/elements/video/logic/videoSize";
import type { VideoCodec } from "mediabunny";

export interface VideoProbe {
	container: "mp4" | "mov" | "webm" | "mkv" | "other";
	videoCodec: VideoCodec | null;
	size: VideoSize;
	decoderConfig: VideoDecoderConfig | null;
}

type VideoCodecProblem = "hevc" | "av1" | "prores" | "unknown";

export type VideoProblem = VideoCodecProblem | "no-video";

interface VideoPlan {
	problem: VideoProblem | null;
	extension: string;
	remux: boolean;
}

const PLAYABLE_CODECS: VideoCodec[] = ["avc", "vp8", "vp9"];

const codecProblemOf = (codec: VideoCodec | null): VideoCodecProblem | null => {
	if (PLAYABLE_CODECS.includes(codec)) return null;
	if (codec === "hevc" || codec === "av1" || codec === "prores") return codec;
	return "unknown";
};

export const planVideo = (probe: VideoProbe | null, fileExtension: string): VideoPlan => {
	if (!probe) return { problem: "no-video", extension: fileExtension, remux: false };
	const problem = codecProblemOf(probe.videoCodec);
	if (BROWSER_VIDEO_EXTENSIONS.includes(probe.container))
		return { problem, extension: probe.container, remux: false };
	return { problem, extension: fileExtension, remux: true };
};
