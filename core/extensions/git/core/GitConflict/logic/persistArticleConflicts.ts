import type { GitMergeResultArticleConflict } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";

const persistArticleConflicts = async (
	files: GitMergeResultArticleConflict[],
	conflictManifest: ConflictManifestProvider | null | undefined,
) => {
	if (files.length === 0) return true;
	if (!conflictManifest) return false;
	if (
		files.some(
			(file) => !file.incomingCommit || !("base" in file) || !("mineFallback" in file) || !("incoming" in file),
		)
	) {
		return false;
	}

	await conflictManifest.apply({
		upsert: files.map((file) => ({
			base: file.base ?? null,
			incoming: file.incoming ?? null,
			incomingChange: file.incomingChange,
			incomingCommit: file.incomingCommit!,
			mineFallback: file.mineFallback ?? null,
			operationId: `${file.incomingCommit!.oid}:${file.path}`,
			properties: [],
			path: file.path,
			...(file.placement ? { placement: file.placement } : {}),
			unresolvedCount: file.unresolvedCount,
		})),
	});
	return true;
};

export default persistArticleConflicts;
