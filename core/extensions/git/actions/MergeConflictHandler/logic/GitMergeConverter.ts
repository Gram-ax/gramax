import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import type { MergeResult, SemanticMergeConflictInfo } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";

const resolvedConflictPath = (r: SemanticMergeConflictInfo): string => {
	if (r.base && r.mine && r.incoming) {
		if (r.incoming.path !== r.base.path && r.mine.path === r.base.path) return r.incoming.path;
		if (r.mine.path !== r.base.path && r.incoming.path === r.base.path) return r.mine.path;
	}
	return (r.mine ?? r.incoming ?? r.base).path;
};

const gitMergeConverter = (mergeResult: MergeResult): GitMergeResult[] => {
	return mergeResult.map((r) => {
		if (!("base" in r)) {
			if (r.ancestor && r.ours && r.theirs) return { status: GitMergeStatus.BothModified, path: r.ours };
			if (r.ancestor && !r.ours && r.theirs) return { status: GitMergeStatus.DeletedByUs, path: r.theirs };
			if (r.ancestor && r.ours && !r.theirs) return { status: GitMergeStatus.DeletedByThem, path: r.ours };
			if (r.ancestor && !r.ours && !r.theirs) return { status: GitMergeStatus.BothDeleted, path: r.ancestor };
			if (!r.ancestor && r.ours && r.theirs) return { status: GitMergeStatus.BothAdded, path: r.ours };
			if (!r.ancestor && !r.ours && r.theirs) return { status: GitMergeStatus.AddedByThem, path: r.theirs };
			if (!r.ancestor && r.ours && !r.theirs) return { status: GitMergeStatus.AddedByUs, path: r.ours };
			throw new Error("Conflict has no sides");
		}

		let status: GitMergeStatus;
		if (r.base && r.mine && r.incoming) status = GitMergeStatus.BothModified;
		else if (r.base && !r.mine && r.incoming) status = GitMergeStatus.DeletedByUs;
		else if (r.base && r.mine && !r.incoming) status = GitMergeStatus.DeletedByThem;
		else if (r.base && !r.mine && !r.incoming) status = GitMergeStatus.BothDeleted;
		else if (!r.base && r.mine && r.incoming) status = GitMergeStatus.BothAdded;
		else if (!r.base && !r.mine && r.incoming) status = GitMergeStatus.AddedByThem;
		else if (!r.base && r.mine && !r.incoming) status = GitMergeStatus.AddedByUs;
		else throw new Error("Conflict has no sides");

		return {
			base: r.base,
			incoming: r.incoming,
			incomingChange: r.incomingChange ?? undefined,
			incomingCommit: r.incomingCommit,
			mineFallback: r.mine,
			path: resolvedConflictPath(r),
			status,
		};
	});
};

export default gitMergeConverter;
