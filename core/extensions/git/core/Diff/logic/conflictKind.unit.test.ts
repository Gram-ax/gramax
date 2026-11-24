import { canKeepBoth, conflictKind } from "@ext/git/core/Diff/logic/conflictKind";
import type { GitConflictSideData } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";

const side = (kind: GitConflictSideData["kind"], text: string | null): GitConflictSideData => ({
	author: null,
	content: text === null ? [] : [{ content: text ? [{ text, type: "text" }] : undefined, type: "paragraph" }],
	date: null,
	kind,
	label: "",
	raw: "",
});

const conflict = (mine: string | null, incoming: string | null, base?: string | null) => ({
	base: base === undefined ? null : side("base", base),
	incoming: side("incoming", incoming),
	mine: side("mine", mine),
});

describe("conflictKind", () => {
	it("calls a block both sides edited a change", () => {
		expect(conflictKind({ conflict: conflict("mine", "theirs", "base") })).toBe("changed");
	});

	it("calls a block with no common ancestor text an addition", () => {
		expect(conflictKind({ conflict: conflict("mine", "theirs", "") })).toBe("added");
		expect(conflictKind({ conflict: conflict("mine", "theirs", null) })).toBe("added");
	});

	it("treats a conflict without a base side as a change, not an addition", () => {
		expect(conflictKind({ conflict: conflict("mine", "theirs") })).toBe("changed");
	});

	it("tells which side deleted the block", () => {
		expect(conflictKind({ conflict: conflict("mine", null, "base") })).toBe("deleted-there");
		expect(conflictKind({ conflict: conflict(null, "theirs", "base") })).toBe("deleted-here");
		expect(conflictKind({ conflict: conflict("", "theirs", "base") })).toBe("deleted-here");
	});

	it("puts an article deletion and a title dispute before the shape of the block", () => {
		const both = conflict("mine", "theirs", "base");
		expect(conflictKind({ conflict: both, deletion: "incoming" })).toBe("article-deleted-there");
		expect(conflictKind({ conflict: both, deletion: "mine" })).toBe("article-deleted-here");
		expect(conflictKind({ conflict: both, property: "title" })).toBe("title");
	});

	it("offers keeping both only for an addition", () => {
		expect(canKeepBoth("added")).toBe(true);
		expect(canKeepBoth("changed")).toBe(false);
		expect(canKeepBoth("title")).toBe(false);
	});
});
