/** What a save of an article's text holds, and so how the article takes it in. */
export enum ArticleSaveMode {
	/** The body alone, from an editor; the properties stay as they are. */
	Body = "body",
	/** The whole file, properties included, from the diff view; the properties it names are updated. */
	File = "file",
	/**
	 * The whole file from the source editor of an article whose properties are unreadable. The
	 * properties must stand between `---` lines and form a YAML mapping; they replace the article's
	 * properties whole, since the file is the only account of them there is.
	 */
	StrictFile = "strict-file",
}

const MODES = new Set<string>(Object.values(ArticleSaveMode));

export const parseArticleSaveMode = (value: unknown): ArticleSaveMode =>
	typeof value === "string" && MODES.has(value) ? (value as ArticleSaveMode) : ArticleSaveMode.Body;
