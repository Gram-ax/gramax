import Path from "@core/FileProvider/Path/Path";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { isVideoPath } from "@ext/markdown/elements/video/logic/videoFormats";

const SCHEME = /^[\w+.-]+:/;

const COVER_EXTENSIONS = ["apng", "avif", "bmp", "gif", "jpeg", "jpg", "png", "svg", "webp"] as const;

export const COVER_IMAGE_MIMES = [...new Set(COVER_EXTENSIONS.map((extension) => MimeTypes[extension]))];

const isCatalogFilePath = (path: string | null | undefined): path is string =>
	!!path && !SCHEME.test(path) && !path.startsWith("/");

export const isCoverImagePath = (path: Path): boolean =>
	(COVER_EXTENSIONS as readonly string[]).includes(path.extension?.toLowerCase());

export const isCatalogCoverPath = (path: string | null | undefined): path is string =>
	isCatalogFilePath(path) && isCoverImagePath(new Path(path));

const isCatalogVideoPath = (path: string | null | undefined): boolean =>
	isCatalogFilePath(path) && isVideoPath(new Path(path));

export default isCatalogVideoPath;
