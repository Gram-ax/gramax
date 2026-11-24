import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import formatComment from "@ext/git/core/GitPublish/logic/formatComment";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const article = (path: string, name: string, status: FileStatus, oldPath = path) => ({
	type: "item" as const,
	name,
	indent: 1,
	filepath: { new: path, old: oldPath },
	overview: { added: 0, removed: 0, isLfs: false, size: 0, status },
});
const picture = (path: string) => ({
	type: "resource" as const,
	name: path,
	indent: 2,
	filepath: { new: path, old: path },
	overview: { added: 0, removed: 0, isLfs: false, size: 0, status: FileStatus.new },
});
const tree = (...entries: object[]) => ({ data: entries }) as unknown as DiffTree;
const all = (data: DiffTree) => new Set(data.data.flatMap((e) => (e.type === "node" ? [] : [e.filepath.new])));

describe("The offered publish message", () => {
	it("names the article and what happened to it", () => {
		const data = tree(article("a/rules.md", "Rules", FileStatus.delete));
		expect(formatComment(data, all(data))).toBe('Delete article "Rules"');
	});

	it("says a returned article came back and from which change", () => {
		const data = tree(article("a/rules.md", "Rules", FileStatus.modified));
		expect(formatComment(data, all(data), { "a/rules.md": "10/2/2026" })).toBe(
			'Return article "Rules" as it was before the change of 10/2/2026',
		);
	});

	it("finds the date of a returned article renamed before publishing", () => {
		const data = tree(article("a/new.md", "Rules", FileStatus.rename, "a/rules.md"));
		expect(formatComment(data, all(data), { "a/rules.md": "10/2/2026" })).toBe(
			'Return article "Rules" as it was before the change of 10/2/2026',
		);
	});

	it("groups several articles by what happened to them in its first line, the files below", () => {
		const data = tree(
			article("a/one.md", "One", FileStatus.delete),
			article("a/two.md", "Two", FileStatus.delete),
			article("a/three.md", "Three", FileStatus.modified),
			picture("a/pic.png"),
		);
		const [title, , ...files] = formatComment(data, all(data)).split("\n");
		expect(title).toBe('Delete: "One", "Two"; update: "Three"');
		expect(files).toEqual([" - a/one.md", " - a/two.md", " - a/three.md", "   - a/pic.png"]);
	});

	it("shows three names of a group and counts the rest", () => {
		const data = tree(...["A", "B", "C", "D", "E"].map((n) => article(`${n}.md`, n, FileStatus.new)));
		expect(formatComment(data, all(data)).split("\n")[0]).toBe('Add: "A", "B", "C" and 2 more');
	});

	it("keeps the file wording when no article changed", () => {
		const data = tree({ ...picture("a/pic.png"), indent: 0 });
		expect(formatComment(data, all(data))).toBe("Update file: a/pic.png");
	});
});
