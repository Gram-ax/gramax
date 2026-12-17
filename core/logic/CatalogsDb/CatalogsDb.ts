import { span } from "@ext/loggers/opentelemetry";

/** Requests to `catalogs.sqlite`, the database the search worker keeps beside the search index. */
export type CatalogsDbRequest =
	| { kind: "read-cache"; cacheKey: string }
	| { kind: "save-cache"; cacheKey: string; cacheValue: string }
	| { kind: "delete-cache"; cacheKey: string; subtree: boolean }
	/**
	 * A catalog tree travels as its JSON text: a string crosses to the worker and back almost for free, an object is
	 * cloned node by node. `ifOpen`: answered only by a worker that has already started; nothing waits for it.
	 */
	| { kind: "read-tree"; key: string; ifOpen?: boolean }
	| { kind: "read-trees"; ifOpen?: boolean }
	| { kind: "save-tree"; key: string; path: string; treeJson: string; alias?: string; ifOpen?: boolean }
	| { kind: "dirty"; paths: string[] }
	| { kind: "git-start"; op: string; paths: string[] }
	| { kind: "git-end"; op: string; paths: string[] }
	| { kind: "search-state"; key: string; catalogs: string[] }
	| {
			kind: "search-saved";
			key: string;
			revision: number;
			catalogs: string[];
			complete: boolean;
			/** Git operations whose tab is still alive; the rest were cut short and are marked dirty again. */
			liveOps?: string[];
			/** Where each catalog lives: one a running git operation writes into is not confirmed yet. */
			catalogPaths?: Record<string, string>;
			/** Confirmed catalogs whose pass could not read everything: read again once per revision and tab. */
			retry?: string[];
	  };

export type CatalogsDbResult =
	| { treeJson: string | null; revision?: number }
	| { trees: Record<string, string> }
	| { cacheValue: string | null }
	| true
	| {
			revision: number;
			indexed: boolean;
			/** The index was last confirmed for this search key: another key's confirmation says nothing about it. */
			confirmedForKey: boolean;
			dirty: boolean;
			catalogs: string[];
			retry: string[];
	  }
	| undefined;

export type CatalogsDbCall = (request: CatalogsDbRequest) => Promise<CatalogsDbResult>;

let call: CatalogsDbCall | undefined;

export const mountCatalogsDb = (request: CatalogsDbCall) => {
	call = request;
};

/** A failed request to the database is answered as none: every caller has a way without it. */
export const noneOnFailure = (error: Error): undefined => {
	span()?.recordException(error);
	return undefined;
};

/** Undefined where there is no database, or it failed. */
export const askCatalogsDb: CatalogsDbCall = (request) =>
	call?.(request).catch(noneOnFailure) ?? Promise.resolve(undefined);
