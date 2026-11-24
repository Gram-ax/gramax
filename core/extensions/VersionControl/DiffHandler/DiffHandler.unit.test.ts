import { FileStatus } from "../../Watchers/model/FileStatus";
import { getDiff } from "./DiffHandler";
import type { DiffHunk } from "./model/DiffHunk";

describe("DiffHandler", () => {
	describe("Finds differences between two files in", () => {
		test("range of text that was deleted", () => {
			const newContent = "content";
			const oldContent = "old content";
			const output: DiffHunk[] = [
				{ type: FileStatus.delete, value: "old " },
				{ value: "content", type: undefined },
			];
			expect(getDiff(oldContent, newContent).changes).toEqual(output);
		});
		test("range of text that was added", () => {
			const newContent = "new content";
			const oldContent = "content";
			const output: DiffHunk[] = [
				{ type: FileStatus.new, value: "new " },
				{ value: "content", type: undefined },
			];
			expect(getDiff(oldContent, newContent).changes).toEqual(output);
		});
		test("ranges of text that were added and deleted", () => {
			const newContent = "n content";
			const oldContent = "old content";
			const output: DiffHunk[] = [
				{ type: FileStatus.delete, value: "old" },
				{ type: FileStatus.new, value: "n" },
				{ value: " content", type: undefined },
			];
			expect(getDiff(oldContent, newContent).changes).toEqual(output);
		});
	});
});
