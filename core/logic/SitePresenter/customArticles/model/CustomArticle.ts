export const CUSTOM_ARTICLES = ["welcome", "403", "Article404", "Catalog404", "500"] as const;

type CustomArticle = (typeof CUSTOM_ARTICLES)[number];

const CUSTOM_ARTICLE_SET: ReadonlySet<string> = new Set(CUSTOM_ARTICLES);

export const isCustomArticle = (name: unknown): name is CustomArticle =>
	typeof name === "string" && CUSTOM_ARTICLE_SET.has(name);

export default CustomArticle;
