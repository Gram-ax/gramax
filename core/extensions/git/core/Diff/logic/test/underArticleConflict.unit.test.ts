import type { ConflictDiffLine } from "@ext/git/core/Diff/logic/model/DiffLine";
import type { ProseMirrorDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import underArticleConflict from "@ext/git/core/Diff/logic/underArticleConflict";

const line = (from: number, to: number): ProseMirrorDiffLine =>
	({ pos: { from, to }, type: "modified" }) as ProseMirrorDiffLine;

const articleLine = (from: number, to: number): ConflictDiffLine =>
	({ conflict: null, pos: { from, to }, type: "conflict" }) as unknown as ConflictDiffLine;

describe("underArticleConflict", () => {
	test("drops the change stripe the decision already covers", () => {
		expect(underArticleConflict([line(0, 12), line(20, 30)], [articleLine(0, 12)])).toEqual([line(20, 30)]);
	});

	test("keeps everything while the article carries no decision", () => {
		const lines = [line(0, 12), line(20, 30)];

		expect(underArticleConflict(lines, [])).toBe(lines);
	});
});
