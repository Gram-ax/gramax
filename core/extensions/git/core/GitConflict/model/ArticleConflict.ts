import type { PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";

export type FrozenConflictSide = {
	path: string;
	oid: string;
};

export type IncomingCommit = {
	oid: string;
	authorName: string;
	authorEmail: string;
	timestamp: number;
};

export type ConflictSide = "mine" | "incoming";

export type ConflictKind = "article" | "file";

/** Both sides moved the article, each to a place of its own; the file stands at mine until decided. */
export type ArticlePlacement = {
	from: string;
	mine: string;
	incoming: string;
	/** Articles moved as one folder share it, and are decided together. */
	group: string;
	decided?: ConflictSide;
	/** Files of the folder that are not articles — images and the like — that go where it goes. */
	companions?: { from: string; mine: string; incoming: string }[];
};

export type RelocatedConflictResource = {
	from: string;
	to: string;
};

export type ArticleConflictRecord = {
	path: string;
	operationId: string;
	kind?: ConflictKind;
	unresolvedCount: number;
	properties: PropertyDispute[];
	/** The answer to a deletion: `true` lets the article go at the end, `false` keeps it, absent is open. */
	deleteOnFinish?: boolean;
	placement?: ArticlePlacement;
	relocatedResources?: RelocatedConflictResource[];
	materializedResources?: string[];
	base: FrozenConflictSide | null;
	mineFallback: FrozenConflictSide | null;
	incoming: FrozenConflictSide | null;
	incomingCommit: IncomingCommit;
	/** The commit that changed this one path, when the range could be walked for it. */
	incomingChange?: IncomingCommit;
};

export type ArticleMoveRecord = {
	path: string;
	oldPath: string;
};

export type ArticleConflictSummary = {
	path: string;
	count: number;
};

export type ArticleConflictCountUpdate = {
	path: string;
	unresolvedCount: number;
};

export type ArticlePropertyUpdate = {
	path: string;
	properties: PropertyDispute[];
};

export type ConflictManifestMutation = {
	upsert?: ArticleConflictRecord[];
	/** Answers to deletions: an article let go leaves the catalog at the end, a kept one stays. */
	deletions?: { path: string; letGo: boolean }[];
	counts?: ArticleConflictCountUpdate[];
	properties?: ArticlePropertyUpdate[];
	placements?: { path: string; decided: ConflictSide }[];
	relocatedResources?: { path: string; resources: RelocatedConflictResource[] }[];
	materializedResources?: { path: string; resources: string[] }[];
	/** Records whose article was moved on disk, by the path they are kept under. */
	relocations?: { from: string; to: string }[];
	remove?: string[];
	/**
	 * Paths the caller believes have nothing left to decide. Unlike `remove`, a record with a property
	 * still in dispute survives — the caller is looking at the body, or at a file that lost its
	 * markers at the very moment the dispute appeared.
	 */
	resolved?: string[];
};

export type PendingConflictOperation = {
	kind: "merge" | "stash";
	incomingParentOid: string;
	oursBranch: string;
	theirsBranch: string;
	squash: boolean;
	deleteAfterMerge: boolean;
	isMergeRequest: boolean;
	branchNameBefore: string | null;
	/** The commit the branch stood on before the operation, so calling it off can go back to it. */
	commitHeadBefore: string | null;
	stashOids: string[];
};

export type ConflictManifest = {
	version: 1;
	files: Record<string, ArticleConflictRecord>;
	moves: Record<string, ArticleMoveRecord>;
	operations: Record<string, PendingConflictOperation>;
};

export type FrozenSnapshot = { kind: "available"; content: string } | { kind: "unavailable" };
