import type { BranchConflict } from "@app/commands/mergeRequests/getBranchConflict";
import { useApi } from "@core-ui/hooks/useApi";
import { ConflictFileView } from "@ext/git/core/GitConflict/components/ConflictFileView";

const side = (content: string | null) => (content === null ? null : { content, oid: "", size: content.length });

/** The two versions of a file the request's branch cannot be merged with another branch in. */
export const MergeRequestConflictView = ({
	path,
	sourceBranch,
	branch,
}: {
	path: string;
	sourceBranch: string;
	branch: string;
}) => {
	const { data } = useApi<BranchConflict | null>({ auto: true, url: (api) => api.getBranchConflict(path, branch) });
	if (!data) return null;

	return (
		<ConflictFileView
			caption={`${sourceBranch} → ${branch}`}
			incoming={side(data.incoming)}
			incomingCommit={null}
			mine={side(data.mine)}
			path={data.path}
		/>
	);
};
