import type {
	ClientArticleProps,
	ClientCatalogProps,
	ClientItemRef,
	OpenGraphData,
} from "@core/SitePresenter/SitePresenter";
import type SideBarData from "@ext/git/actions/Publish/model/SideBarData";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { SourceLine } from "@ext/markdown/core/Parser/Error/parseErrorSnippet";
import type { RenderableTreeNodes } from "@ext/markdown/core/render/logic/Markdoc";
import type { ItemLink } from "@ext/navigation/NavigationLinks";

export type ArticlePageMode = "edit" | "markdown" | "read";

export type ArticleDiffData = { sideBarData: SideBarData; scope: TreeReadScope; oldScope: TreeReadScope };

export type PageErrorKind =
	| "markup"
	| "properties"
	| "article-not-found"
	| "catalog-not-found"
	| "forbidden"
	| "unknown";

/** What every page error carries: which kind it is, and the path it is about when there is one. */
type PageErrorOf<K extends PageErrorKind> = { kind: K; path?: string };

/** What a parser said about the place it stopped, whichever half of the file it was reading. */
type ParseFailureOf<K extends PageErrorKind> = PageErrorOf<K> & {
	/** 1-based line of the file; absent when the failure could not be placed. */
	line?: number;
	/** The lines around `line`, numbered as they are in the file. */
	source?: SourceLine[];
	/** Node names as the schema spells them, untranslated. */
	mismatch?: { node: string; nodeLine?: number; got: string; expected: string[] };
	reason?: string;
};

/** The body did not parse. The properties are intact, so the article keeps its title and place. */
export type MarkupError = ParseFailureOf<"markup">;

/** The properties did not parse. The article has no title, no place in the list, and no way to save. */
export type PropertiesError = ParseFailureOf<"properties">;

/** Either half of a file Gramax read but could not make sense of; both render the same details. */
export type UnreadableArticle = MarkupError | PropertiesError;

/** The path is the one the reader asked for — the page quotes it back, so it is never empty. */
export type MissingArticle = PageErrorOf<"article-not-found"> & { path: string };

export type MissingCatalog = PageErrorOf<"catalog-not-found"> & { path: string };

/** A private article, on a portal, opened by someone who is not on its list. */
export type ForbiddenArticle = PageErrorOf<"forbidden">;

/** Anything else that stopped the page from being built — git, the file system, a bug. */
export type UnknownFailure = PageErrorOf<"unknown"> & {
	/** Withheld from a reader who cannot act on it. */
	reason?: string;
};

/** Why a page has no article on it. Every kind renders through the same page. */
export type PageError =
	| MarkupError
	| PropertiesError
	| MissingArticle
	| MissingCatalog
	| ForbiddenArticle
	| UnknownFailure;

/** The response code a page error answers with: the number is the reason, not a second fact about it. */
const pageErrorCodes: Record<PageErrorKind, number> = {
	markup: 500,
	properties: 500,
	unknown: 500,
	"article-not-found": 404,
	"catalog-not-found": 404,
	forbidden: 403,
};

export const pageErrorCode = (pageError?: PageError): number | null =>
	pageError ? pageErrorCodes[pageError.kind] : null;

type BaseArticlePageData = {
	articleProps: ClientArticleProps;
	pageError?: PageError;
	catalogProps: ClientCatalogProps;
	itemLinks: ItemLink[];
	rootRef?: ClientItemRef;
	mode: ArticlePageMode;
	diff?: ArticleDiffData;
};

type DiffArticlePageOptions = { diff?: true; scope?: string; oldScope?: string };

type BaseArticlePageOptions = DiffArticlePageOptions & {
	mode: ArticlePageMode;
};

export type EditArticlePageData = BaseArticlePageData & {
	content: string;
	mode: "edit";
};
type EditArticlePageOptions = BaseArticlePageOptions & {
	mode: "edit";
};

export type MarkdownArticlePageData = BaseArticlePageData & {
	content: string;
	mode: "markdown";
	/** `content` is the whole file, frontmatter included, and is written back as one. */
	isWholeFile?: boolean;
	/**
	 * 1-based line of the file where `content` begins — `1` when the whole file is shown. The view
	 * numbers its lines from it, so what the reader sees in the gutter is the line of the file, and
	 * a line named elsewhere (a parse error, a link) points at the same place here.
	 */
	bodyStartLine?: number;
};
type MarkdownArticlePageOptions = BaseArticlePageOptions & {
	mode: "markdown";
};

export type ReadonlyArticlePageData = BaseArticlePageData & {
	openGraphData: OpenGraphData;
	content: RenderableTreeNodes;
	mode: "read";
};
type ReadonlyArticlePageOptions = BaseArticlePageOptions & {
	mode: "read";
};

export type ArticlePageOptions = EditArticlePageOptions | ReadonlyArticlePageOptions | MarkdownArticlePageOptions;

export type ArticlePageData = EditArticlePageData | ReadonlyArticlePageData | MarkdownArticlePageData;

export type ArticlePageDataWithContent = EditArticlePageData | ReadonlyArticlePageData | MarkdownArticlePageData;
