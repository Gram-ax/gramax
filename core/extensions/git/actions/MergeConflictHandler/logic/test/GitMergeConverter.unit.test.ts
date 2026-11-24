import gitMergeConverter from "@ext/git/actions/MergeConflictHandler/logic/GitMergeConverter";
import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import type { SemanticMergeConflictInfo } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";

const side = (name: string) => ({ oid: `${name}-oid`, path: `${name}.md` });
const conflict = (overrides: Partial<SemanticMergeConflictInfo> = {}): SemanticMergeConflictInfo => ({
	base: side("base"),
	incoming: side("incoming"),
	incomingCommit: { authorEmail: "a@example.com", authorName: "Author", oid: "commit", timestamp: 1 },
	mine: side("mine"),
	...overrides,
});

test.each([
	[conflict(), GitMergeStatus.BothModified, "mine.md"],
	[conflict({ mine: null }), GitMergeStatus.DeletedByUs, "incoming.md"],
	[conflict({ incoming: null }), GitMergeStatus.DeletedByThem, "mine.md"],
	[conflict({ incoming: null, mine: null }), GitMergeStatus.BothDeleted, "base.md"],
	[conflict({ base: null }), GitMergeStatus.BothAdded, "mine.md"],
	[conflict({ base: null, mine: null }), GitMergeStatus.AddedByThem, "incoming.md"],
	[conflict({ base: null, incoming: null }), GitMergeStatus.AddedByUs, "mine.md"],
])("preserves semantic sides while deriving legacy status", (input, status, path) => {
	expect(gitMergeConverter([input])).toEqual([
		{
			base: input.base,
			incoming: input.incoming,
			incomingCommit: input.incomingCommit,
			mineFallback: input.mine,
			path,
			status,
		},
	]);
});
