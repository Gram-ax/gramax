import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import pairBothMoved from "@ext/git/core/GitConflict/logic/pairBothMoved";

const side = (path: string) => ({ oid: `${path}-oid`, path });

const deletedByBoth = (path: string) => ({ base: side(path), path, status: GitMergeStatus.BothDeleted });
const addedByMe = (path: string) => ({ mineFallback: side(path), path, status: GitMergeStatus.AddedByUs });
const addedByThem = (path: string) => ({ incoming: side(path), path, status: GitMergeStatus.AddedByThem });

describe("pairBothMoved", () => {
	test("joins the three paths of one article both sides moved into a conflict at my place", () => {
		const { paired, rest, sourcesOf } = pairBothMoved([
			addedByMe("mine/test.md"),
			deletedByBoth("test.md"),
			addedByThem("theirs/test.md"),
		]);

		expect(rest).toEqual([]);
		expect(sourcesOf(paired[0]).map((file) => file.path)).toEqual(["test.md", "mine/test.md", "theirs/test.md"]);
		expect(paired).toEqual([
			{
				base: side("test.md"),
				incoming: side("theirs/test.md"),
				incomingChange: undefined,
				incomingCommit: undefined,
				mineFallback: side("mine/test.md"),
				path: "mine/test.md",
				placement: {
					from: "test.md",
					group: "|mine|theirs|test.md",
					incoming: "theirs/test.md",
					mine: "mine/test.md",
				},
				status: GitMergeStatus.BothModified,
			},
		]);
	});

	test("gives every article of a moved folder the folder's group", () => {
		const { paired } = pairBothMoved([
			deletedByBoth("guide/_index.md"),
			deletedByBoth("guide/start.md"),
			addedByMe("mine/guide/_index.md"),
			addedByMe("mine/guide/start.md"),
			addedByThem("theirs/guide/_index.md"),
			addedByThem("theirs/guide/start.md"),
		]);

		expect(paired.map((file) => [file.path, file.placement.incoming])).toEqual([
			["mine/guide/_index.md", "theirs/guide/_index.md"],
			["mine/guide/start.md", "theirs/guide/start.md"],
		]);
		expect(new Set(paired.map((file) => file.placement.group))).toEqual(new Set(["|mine|theirs|guide"]));
	});

	test("leaves files that only look alike when the match is not the single one", () => {
		const files = [
			deletedByBoth("test.md"),
			addedByMe("a/test.md"),
			addedByMe("b/test.md"),
			addedByThem("c/test.md"),
		];

		const result = pairBothMoved(files);
		expect(result.paired).toEqual([]);
		expect(result.rest).toEqual(files);
	});

	test("leaves a deletion both sides made alone", () => {
		const files = [deletedByBoth("test.md"), addedByMe("mine/other.md")];

		expect(pairBothMoved(files).rest).toEqual(files);
	});
});
