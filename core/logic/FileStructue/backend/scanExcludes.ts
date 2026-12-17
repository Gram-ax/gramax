const functionalFolders = [".git", ".idea", ".vscode", "node_modules", ".DS_Store"];

/** Names a catalog walk never descends into or reports as an item. */
export const FS_EXCLUDE_FILENAMES = [
	...functionalFolders,
	".snippets", // legacy
	".icons",
	".gramax",
	".claude",
	".codex",
];

/** Names a workspace walk never treats as a catalog directory. */
export const FS_EXCLUDE_CATALOG_NAMES = [
	...functionalFolders,
	"IndexCaches", // Legacy
	".storage",
	".workspace",
];

export const isMarkdown = (name: string): boolean => name.endsWith(".md");

export const DOC_ROOT_FILENAMES = [
	".doc-root.yaml",
	".docroot.yaml",
	".doc-root.yml",
	".docroot.yml",
	"doc-root.yaml",
	"docroot.yaml",
	"doc-root.yml",
	"docroot.yml",
] as const;

export const logicalArticlePath = (path: string): string =>
	path.replace(/(?:^|\/)_index\.md$/, "").replace(/\.md$/, "");
