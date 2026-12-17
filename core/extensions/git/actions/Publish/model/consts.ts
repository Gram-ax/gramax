import ResourceExtensions from "@core/Resource/ResourceExtensions";

export const IMG_FILE_TYPES = [...ResourceExtensions.images, "svg"];

export const DOCUMENT_SIZE_LIMIT_BYTES = 1024 * 1024; // 1MB

export const KNOWN_TEXT_EXTENSIONS = [
	"md",
	"markdown",
	"txt",
	"json",
	"js",
	"ts",
	"tsx",
	"jsx",
	"css",
	"scss",
	"less",
	"html",
	"htm",
	"xml",
	"yaml",
	"yml",
	"env",
	"ini",
	"cfg",
	"conf",
	"log",
	"csv",
	"sql",
	"sh",
	"bash",
	"py",
	"rb",
	"go",
	"rs",
	"java",
	"kt",
	"swift",
	"c",
	"cpp",
	"h",
	"hpp",
];
