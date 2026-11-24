import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";

export interface VideoArticle {
	provider?: ArticleProviderType;
	articleId?: string;
	articlePath?: string;
}

const files = new Map<string, File>();

export const articleKey = ({ provider, articleId, articlePath }: VideoArticle) =>
	[provider, articleId || articlePath].join("\n");

export const videoFileKey = (article: VideoArticle, path: string) => [articleKey(article), path].join("\n");

export const rememberAddedVideo = (article: VideoArticle, path: string, file: File) => {
	files.set(videoFileKey(article, path), file);
};

export const takeAddedVideo = (article: VideoArticle, path: string): File | null => {
	const key = videoFileKey(article, path);
	const file = files.get(key) ?? null;
	files.delete(key);
	return file;
};
