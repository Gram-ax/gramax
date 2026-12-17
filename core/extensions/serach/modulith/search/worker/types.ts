import type { CatalogsDbRequest, CatalogsDbResult } from "@core/CatalogsDb/CatalogsDb";
import type { SearchArticleMetadata } from "@ext/serach/modulith/SearchArticle";
import type {
	GetArticlePayloadsArgs,
	GetArticlePayloadsResult,
	SearchBatchArgs,
	SearchResult,
	UpdateArgs,
} from "@ext/serach/modulith/search/ModulithSearchClient";
import type { SimpleError } from "@ext/serach/modulith/utils/SimpleError";

export type SearchWorkerInMessage =
	| SearchWorkerInitInMessage
	| SearchWorkerUpdateInMessage
	| SearchWorkerCommitInMessage
	| SearchWorkerSearchBatchInMessage
	| SearchWorkerGetArticlePayloadsInMessage
	| SearchWorkerGetItemsHashesInMessage
	| SearchWorkerFsInMessage
	| { type: "catalogsDb"; requestId: string; request: CatalogsDbRequest };

export type SearchIndexEngine = "sqlite";

export type SearchWorkerInitInMessage = {
	type: "init";
	requestId: string;
	tenant: string;
	cacheRoot: string;
	articleStorageRoot: string;
	engine?: SearchIndexEngine;
};

export type SearchWorkerUpdateInMessage = {
	type: "update";
	requestId: string;
	args: UpdateArgs;
};

export type SearchWorkerCommitInMessage = {
	type: "commit";
	requestId: string;
};

export type SearchWorkerSearchBatchInMessage = {
	type: "searchBatch";
	requestId: string;
	args: SearchBatchArgs;
};

export type SearchWorkerGetArticlePayloadsInMessage = {
	type: "getArticlePayloads";
	requestId: string;
	args: GetArticlePayloadsArgs;
};

export type SearchWorkerGetItemsHashesInMessage = {
	type: "getItemsHashes";
	requestId: string;
	articleIds: string[];
};

export type SearchWorkerFsInMessage = {
	type: "fs";
	requestId: string;
} & ({ ok: true; result: unknown } | { ok: false; error: SimpleError });

export type SearchWorkerOutMessage =
	| SearchWorkerOkOutMessage
	| SearchWorkerResultSearchBatchOutMessage
	| SearchWorkerResultGetArticlePayloadsOutMessage
	| SearchWorkerResultItemsHashesOutMessage
	| SearchWorkerResultErrorOutMessage
	| SearchWorkerResultProgressOutMessage
	| SearchWorkerIndexReopenedOutMessage
	| SearchWorkerFsOutMessage
	| { type: "catalogsDb"; requestId: string; result: CatalogsDbResult };

export type SearchWorkerOkOutMessage = {
	type: "ok";
	requestId: string;
};

export type SearchWorkerResultSearchBatchOutMessage = {
	type: "searchResult";
	requestId: string;
	result: SearchResult[][];
};

export type SearchWorkerResultGetArticlePayloadsOutMessage = {
	type: "getArticlePayloads";
	requestId: string;
	result: GetArticlePayloadsResult<SearchArticleMetadata>;
};

export type SearchWorkerResultItemsHashesOutMessage = {
	type: "itemsHashes";
	requestId: string;
	result: (string | undefined)[];
};

export type SearchWorkerResultErrorOutMessage = {
	type: "error";
	requestId: string;
	error: SimpleError;
};

export type SearchWorkerResultProgressOutMessage = {
	type: "progress";
	requestId: string;
	progress: number;
};

/** This window's worker took the index over from a closed one: what that one had not committed is not in it. */
export type SearchWorkerIndexReopenedOutMessage = {
	type: "indexReopened";
};

export type SearchWorkerFsOutMessage = {
	type: "fs";
	requestId: string;
	scope: FsScope;
	method: FsRequestMethod;
	args: Record<string, unknown>;
};

export type FsScope = "cache" | "articleStorage";

export type FsRequestMethod =
	| "exists"
	| "write"
	| "read"
	| "readAsArrayBuffer"
	| "delete"
	| "mkdir"
	| "readdir"
	| "isRootPathExists"
	| "createRootPathIfNeed";
