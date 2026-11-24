import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitStash from "@ext/git/core/model/GitStash";
import { span } from "@ext/loggers/opentelemetry";

const replayStash = async (
	gvc: GitVersionControl,
	stash: GitStash,
	options?: { deleteAfterApply?: boolean },
): Promise<GitMergeResult[]> => {
	try {
		return await gvc.applyStash(stash, options);
	} catch (error) {
		span()?.addEvent("stash-apply-against-index", { stash: stash.toString(), error: String(error) });
		return await gvc.applyStash(stash, { ...options, againstIndex: true });
	}
};

export default replayStash;
