import type Path from "@core/FileProvider/Path/Path";
import { isMediaMime, type MediaMime } from "@ext/media/stream/ticket";

interface VideoFormat {
	mime: string;
	playedByBrowsers?: true;
}

const VIDEO_FORMATS: Record<string, VideoFormat> = {
	mp4: { mime: "video/mp4", playedByBrowsers: true },
	webm: { mime: "video/webm", playedByBrowsers: true },
	mov: { mime: "video/quicktime" },
	m4v: { mime: "video/x-m4v" },
	mkv: { mime: "video/x-matroska" },
	avi: { mime: "video/x-msvideo" },
	ogv: { mime: "video/ogg" },
	"3gp": { mime: "video/3gpp" },
	mpg: { mime: "video/mpeg" },
	mpeg: { mime: "video/mpeg" },
	wmv: { mime: "video/x-ms-wmv" },
	flv: { mime: "video/x-flv" },
};

const formatOf = (extension: string | undefined): VideoFormat | undefined => {
	const key = extension?.toLowerCase();
	return key !== undefined && Object.hasOwn(VIDEO_FORMATS, key) ? VIDEO_FORMATS[key] : undefined;
};

export const VIDEO_EXTENSIONS = Object.keys(VIDEO_FORMATS);

export const BROWSER_VIDEO_EXTENSIONS = VIDEO_EXTENSIONS.filter(
	(extension) => VIDEO_FORMATS[extension].playedByBrowsers,
);

export const isVideoExtension = (extension: string | undefined): boolean => !!formatOf(extension);

export const isVideoPath = (path: Path): boolean => isVideoExtension(path.extension);

export const videoMime = (extension: string | undefined): string =>
	formatOf(extension)?.mime ?? "application/octet-stream";

export const videoExtensionOfMime = (mime: string): string | undefined =>
	VIDEO_EXTENSIONS.find((extension) => VIDEO_FORMATS[extension].mime === mime);

export const streamableMime = (extension: string | undefined): MediaMime | null => {
	const mime = videoMime(extension);
	return isMediaMime(mime) ? mime : null;
};

export const STREAMED_VIDEO_EXTENSIONS = VIDEO_EXTENSIONS.filter((extension) => streamableMime(extension));
