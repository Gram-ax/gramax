import Path from "@core/FileProvider/Path/Path";
import type { DiffTree2TreeFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import collectIncomingMoves from "@ext/git/core/GitConflict/logic/collectIncomingMoves";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const change = (status: FileStatus, path: string, oldPath = path): DiffTree2TreeFile =>
	({ added: 0, deleted: 0, oldPath: new Path(oldPath), path: new Path(path), status }) as DiffTree2TreeFile;

describe("moves the other side made under my unpublished changes", () => {
	test("a file I was changing has moved: where it went is worth saying", () => {
		const moves = collectIncomingMoves([change(FileStatus.rename, "new.md", "old.md")], new Set(["old.md"]));

		expect(moves).toEqual([{ oldPath: "old.md", path: "new.md" }]);
	});

	test("a file I never touched moves without me", () => {
		expect(collectIncomingMoves([change(FileStatus.rename, "new.md", "old.md")], new Set(["other.md"]))).toEqual(
			[],
		);
	});

	test("a file I was changing that only changed upstream has not moved", () => {
		expect(collectIncomingMoves([change(FileStatus.modified, "article.md")], new Set(["article.md"]))).toEqual([]);
	});
});
