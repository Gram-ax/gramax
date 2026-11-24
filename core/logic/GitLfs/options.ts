import { VIDEO_EXTENSIONS } from "@ext/markdown/elements/video/logic/videoFormats";

export const DEFAULT_LFS_PATTERNS = [
	"*.jpg",
	"*.jpeg",
	"*.png",
	"*.webp",
	"*.gif",

	...VIDEO_EXTENSIONS.map((extension) => `*.${extension}`),

	"*.pdf",
	"*.doc",
	"*.docx",
	"*.xls",
	"*.xlsx",
	"*.ppt",
	"*.pptx",

	"*.zip",
	"*.rar",
	"*.7z",
	"*.tar",
	"*.gz",
	"*.bz2",
];

export type LfsOptions = {
	patterns: string[];
	lazy: boolean;
};
