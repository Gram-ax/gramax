import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";

export const applyFrozenConflictSide = async (
	fp: FileProvider,
	manifest: Pick<ConflictManifestProvider, "readSnapshotAsBinary">,
	target: Path,
	conflict: Pick<GitMergeResult, "path" | "mineFallback" | "incoming">,
	side: "mine" | "incoming",
): Promise<"written" | "deleted"> => {
	const chosen = side === "mine" ? conflict.mineFallback : conflict.incoming;
	if (chosen) {
		const bytes = await manifest.readSnapshotAsBinary(chosen);
		if (!bytes) throw new Error(`Cannot resolve conflict for ${conflict.path}: frozen snapshot unavailable`);
		await fp.write(target, bytes);
		return "written";
	}
	if (await fp.exists(target)) await fp.delete(target);
	return "deleted";
};
