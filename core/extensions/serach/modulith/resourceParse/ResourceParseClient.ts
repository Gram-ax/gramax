import type { ResourceReadSource } from "@core/FileProvider/ResourceReadSource";
import type { SearchArticleItems } from "@ext/serach/modulith/SearchArticle";
import type { ArticleId } from "@ics/article-search/article";
import type { ProgressCallback } from "@ics/article-search-utils";
import type { Buffer } from "buffer";

/**
 * How many resources a client parses at once. One: the indexing peak is the sum of the files parsed together, and a
 * machine with 2 GB of memory has to fit it; indexing runs in the background and may take longer.
 */
export const RESOURCE_PARSE_PARALLEL_LIMIT = 1;

export interface ResourceParseClient {
	parseResource(
		articleId: ArticleId,
		title: string,
		format: ResourceParseFormat,
		data: Buffer,
		progressCallback?: ProgressCallback,
	): Promise<SearchArticleItems | null>;
	parseResourceFile?(
		args: ResourceParseFileArgs,
		progressCallback?: ProgressCallback,
	): Promise<ResourceParseFileResult | null>;
	terminate(): Promise<void>;
}

export type ResourceParseFileArgs = {
	source: ResourceReadSource;
	articleId: ArticleId;
	title: string;
	format: ResourceParseFormat;
	knownHash?: string;
};

export type ResourceParseFileResult = {
	hash: string;
	items: SearchArticleItems | undefined;
};

// The parser itself failed on the file, as opposed to a timeout or a lost worker: parsing it again gives the same.
export class ResourceParseError extends Error {
	constructor(
		message: string,
		options?: ErrorOptions,
		readonly contentHash?: string,
	) {
		super(message, options);
	}
}

export type ResourceParseFormat = "pdf" | "docx" | "spreadsheet" | "presentation";

const FORMAT_BY_EXTENSION: Record<string, ResourceParseFormat> = {
	pdf: "pdf",
	docx: "docx",
	xlsx: "spreadsheet",
	xls: "spreadsheet",
	xlsm: "spreadsheet",
	xlsb: "spreadsheet",
	xltx: "spreadsheet",
	ods: "spreadsheet",
	pptx: "presentation",
	pptm: "presentation",
};

export function getResourceParseFormat(extension: string | undefined): ResourceParseFormat | undefined {
	return extension ? FORMAT_BY_EXTENSION[extension.toLowerCase()] : undefined;
}
