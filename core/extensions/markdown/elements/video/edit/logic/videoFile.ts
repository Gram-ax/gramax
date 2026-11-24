import Path from "@core/FileProvider/Path/Path";
import {
	isVideoExtension,
	VIDEO_EXTENSIONS,
	videoExtensionOfMime,
} from "@ext/markdown/elements/video/logic/videoFormats";

// An OS that does not know a format's MIME type leaves it out of `video/*` in the file picker.
export const VIDEO_FILE_ACCEPT = ["video/*", ...VIDEO_EXTENSIONS.map((extension) => `.${extension}`)].join(",");

export const extensionOf = ({ name, type }: Pick<File, "name" | "type">): string =>
	new Path(name).extension?.toLowerCase() ?? videoExtensionOfMime(type) ?? "";

export const isVideoUpload = (file: Pick<File, "name" | "type">): boolean => isVideoExtension(extensionOf(file));
