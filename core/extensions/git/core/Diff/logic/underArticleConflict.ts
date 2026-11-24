import type { ConflictDiffLine } from "@ext/git/core/Diff/logic/model/DiffLine";
import type { ProseMirrorDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";

const covers = (line: ConflictDiffLine, pos: number) => pos >= line.pos.from && pos <= line.pos.to;

const underArticleConflict = (lines: ProseMirrorDiffLine[], articleLines: ConflictDiffLine[]): ProseMirrorDiffLine[] =>
	articleLines.length === 0
		? lines
		: lines.filter((line) => !articleLines.some((articleLine) => covers(articleLine, line.pos.from)));

export default underArticleConflict;
