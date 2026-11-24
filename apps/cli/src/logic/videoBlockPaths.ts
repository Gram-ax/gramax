import type Path from "@core/FileProvider/Path/Path";
import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import type { JSONContent } from "@tiptap/core";

/** An article's files by absolute path, and the paths of those its video blocks show. */
export interface ArticleFiles {
	files: Path[];
	videos: Set<string>;
}

const videoBlockPaths = (node: JSONContent): string[] => [
	...(node.type === "video" && isCatalogVideoPath(node.attrs.path) ? [node.attrs.path] : []),
	...(node.content ?? []).flatMap(videoBlockPaths),
];

/** Files only video blocks show: a file any article links to ships whole, as an attachment, for every article. */
export const videoOnlyFiles = (articles: ArticleFiles[]): Set<string> => {
	const attached = new Set(
		articles.flatMap(({ files, videos }) => files.map((file) => file.value).filter((file) => !videos.has(file))),
	);
	return new Set(articles.flatMap(({ videos }) => [...videos]).filter((video) => !attached.has(video)));
};

export default videoBlockPaths;
