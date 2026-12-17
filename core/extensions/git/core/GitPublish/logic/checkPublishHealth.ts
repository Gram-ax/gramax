import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import asyncUtils from "@core/utils/asyncUtils";
import checkPublishProtectedBranch from "@ext/enterprise/utils/checkPublishProtectedBranch";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { getGitErrorCode } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import isOpenConflict, { hasDisputeOutsideText, isFileConflict } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { getStateConflictFiles } from "@ext/git/core/GitConflict/logic/stateConflictFiles";
import {
	type PublishArticleConflict,
	PublishHealthcheckCode,
	type PublishHealthcheckResult,
} from "@ext/git/core/GitPublish/PublishHealthcheck";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

export const isNoMergeBase = (e: unknown): boolean => getGitErrorCode(e) === GitErrorCode.NoMergeBaseError;

const checkPublishHealth = async (
	app: Application,
	ctx: Context,
	catalog: ReadonlyCatalog,
	gesUrl?: string,
): Promise<PublishHealthcheckResult> => {
	const storage = catalog.repo.storage;
	if (!storage) return { code: PublishHealthcheckCode.NoStorageConnected };
	const fromStatus: PublishArticleConflict[] = (await catalog.repo.gvc.getChanges("index", false, true)).flatMap(
		(entry) =>
			entry.status === FileStatus.conflict && entry.unresolvedCount
				? [{ count: entry.unresolvedCount, path: entry.path.value }]
				: [],
	);

	// Read the manifest here as well, instead of trusting the status with it. The status gets its
	// conflict marks from the same file through the native reader, which answers with nothing when it
	// cannot read it — and nothing is indistinguishable from a catalog with everything resolved.
	const manifest = catalog.repo.conflictManifest;
	const read = manifest ? await manifest.read() : null;
	const records = read ? Object.values(read.files) : [];
	if (manifest?.unreadable) return { code: PublishHealthcheckCode.HasGitConflicts };

	const taggedFromStatus: PublishArticleConflict[] = fromStatus.map((conflict) =>
		isFileConflict(read?.files[conflict.path]) ? { ...conflict, kind: "file" } : conflict,
	);
	const counted = new Set(taggedFromStatus.map((conflict) => conflict.path));
	const fromRecords = await asyncUtils.mapAsync(
		records.filter((record) => isOpenConflict(record) && !counted.has(record.path)),
		async (record): Promise<PublishArticleConflict | null> => {
			if (isFileConflict(record)) return { count: 1, kind: "file", path: record.path };
			const conflict: PublishArticleConflict = { count: Math.max(record.unresolvedCount, 1), path: record.path };
			if (hasDisputeOutsideText(record)) return conflict;
			// The record outlives the article when the article is deleted or moved away, and counting it
			// leaves the publish button lit over a conflict with nothing on screen to answer.
			const path = catalog.repo.path.join(new Path(record.path));
			return (await catalog.repo.fileProvider.exists(path)) ? conflict : null;
		},
	);
	const manifestConflicts = [...taggedFromStatus, ...fromRecords.filter((conflict) => conflict !== null)];
	const repositoryState = (await catalog.repo.getState()).inner;
	const knownPaths = new Set(manifestConflicts.map((conflict) => conflict.path));
	const extraStateConflicts: PublishArticleConflict[] = getStateConflictFiles(repositoryState)
		.filter((file) => !knownPaths.has(file.path))
		.map((file) => ({ count: 1, kind: "file", path: file.path }));
	const conflicts = [...manifestConflicts, ...extraStateConflicts];
	const hasArticleConflicts = conflicts.some((conflict) => conflict.kind !== "file");
	// A merge has to end in its own merge commit, which a plain commit in between would skip.
	const operations = Object.values(read?.operations ?? {});
	const canPublishAround =
		repositoryState.value !== "mergeConflict" &&
		(repositoryState.value === "stashConflict" || operations.length > 0) &&
		operations.every((operation) => operation.kind === "stash");
	if (hasArticleConflicts) {
		return {
			canPublishAround,
			code: PublishHealthcheckCode.HasUnresolvedArticleConflicts,
			conflicts,
		};
	}

	if (repositoryState.value === "mergeConflict" || repositoryState.value === "stashConflict") {
		return {
			canPublishAround,
			code: PublishHealthcheckCode.HasGitConflicts,
			conflicts,
		};
	}

	// After the conflicts: on a protected branch the panel offers a new branch, and a conflict still
	// open there is what blocks it — the reader has to see the conflict first, not the branch.
	const res = await checkPublishProtectedBranch(app, ctx, catalog, gesUrl);
	if (res) return res;

	const sourceData = app.rp.getSourceData(ctx, await storage.getSourceName());

	try {
		const shouldSync = await catalog.repo.isShouldSync({
			data: sourceData,
			shouldFetch: true,
		});

		const currentBranch = await catalog.repo.gvc.getCurrentBranch();
		const remoteBranch = currentBranch.getData().remoteName;
		if (shouldSync && remoteBranch) {
			const conflicts = await catalog.repo.gvc.hasMergeConflictsWithRemoteBranch(
				remoteBranch,
				sourceData.raw as GitSourceData,
			);
			if (conflicts.length > 0) return { code: PublishHealthcheckCode.HasGitConflicts };
		}
	} catch (e) {
		if (e instanceof GitError || isNoMergeBase(e)) return { code: PublishHealthcheckCode.Ok };
		throw e;
	}

	return { code: PublishHealthcheckCode.Ok };
};

export default checkPublishHealth;
