import moveDiffLine from "@ext/git/core/Diff/logic/moveDiffLine";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const side = (line: ReturnType<typeof moveDiffLine>, dropped: FileStatus) =>
	line.diff.hunks
		.filter((hunk) => hunk.type !== dropped)
		.map((hunk) => hunk.value)
		.join("");

describe("moveDiffLine", () => {
	test("spells out the path the article left and the one it is on now", () => {
		const line = moveDiffLine({ oldPath: "docs/old.md", path: "guides/new.md" });

		expect(line.type).toBe("breadcrumb");
		expect(side(line, FileStatus.new)).toBe("docs/old.md");
		expect(side(line, FileStatus.delete)).toBe("guides/new.md");
	});

	test("draws nothing for an article that stayed where it was", () => {
		expect(moveDiffLine(null)).toBeNull();
	});
});
