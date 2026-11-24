import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import {
	getRestoreState,
	type RestoreContext,
	rowsUnder,
	sectionPagesOf,
} from "@ext/git/core/RestoreFromRevision/restoreState";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const row = (
	status: FileStatus,
	{
		old = "a/b.md",
		now = "a/b.md",
		live = undefined as string | undefined,
		resources = [] as string[],
		indent = 1,
	} = {},
) =>
	({
		type: "item",
		indent,
		pathname: "cat:commit-x/a/b",
		livePathname: live,
		filepath: { old, new: now },
		overview: { added: 0, removed: 0, status },
		resources: resources.map((path) => ({ filePath: { path, oldPath: path } })),
	}) as unknown as DiffFlattenTreeAnyItem;

const context = (over: Partial<RestoreContext> = {}): RestoreContext => ({
	canRestore: true,
	hasConflicts: false,
	isUnpublished: () => false,
	...over,
});

describe("Return as it was before this change", () => {
	it("offers a deleted article whose place is free", () => {
		expect(getRestoreState(row(FileStatus.delete), context())).toEqual({
			kind: "enabled",
			items: [{ old: "a/b.md", new: "a/b.md" }],
		});
	});

	it("offers a changed article that is still where the change left it", () => {
		expect(getRestoreState(row(FileStatus.modified, { live: "/cat/a/b" }), context()).kind).toBe("enabled");
	});

	it("returns a renamed article to its old place", () => {
		expect(
			getRestoreState(row(FileStatus.rename, { old: "a/b.md", now: "a/c.md", live: "/cat/a/c" }), context()),
		).toEqual({
			kind: "enabled",
			items: [{ old: "a/b.md", new: "a/c.md" }],
		});
	});

	it.each([
		["an article the change created", row(FileStatus.new, { live: "/cat/a/b" }), context()],
		["a commit that cannot be returned from", row(FileStatus.delete), context({ canRestore: false })],
		["a section row", { type: "node", breadcrumbs: [], indent: 0 } as unknown as DiffFlattenTreeAnyItem, context()],
	])("has no arrow on %s", (_, entry, ctx) => {
		expect(getRestoreState(entry, ctx)).toEqual({ kind: "hidden" });
	});

	it.each([
		["merge", row(FileStatus.delete), context({ hasConflicts: true })],
		["occupied", row(FileStatus.delete, { live: "/cat/a/b" }), context()],
		["moved", row(FileStatus.modified), context()],
		[
			"unpublished",
			row(FileStatus.modified, { live: "/cat/a/b" }),
			context({ isUnpublished: (p) => p === "a/b.md" }),
		],
		[
			"unpublished",
			row(FileStatus.delete, { resources: ["a/img.png"] }),
			context({ isUnpublished: (p) => p === "a/img.png" }),
		],
	])("is off with the reason %s", (reason, entry, ctx) => {
		expect(getRestoreState(entry, ctx)).toEqual({ kind: "disabled", reason });
	});

	describe("a section row", () => {
		const section = row(FileStatus.delete, { old: "a/_index.md", now: "a/_index.md", indent: 0 });
		const article = row(FileStatus.delete, { old: "a/b.md", now: "a/b.md", indent: 1 });
		const created = row(FileStatus.new, { old: "a/c.md", now: "a/c.md", live: "/cat/a/c", indent: 1 });
		const next = row(FileStatus.delete, { old: "z.md", now: "z.md", indent: 0 });
		const entries = [section, article, created, next];

		it("stands for the rows under it, up to the next row at its depth", () => {
			expect(rowsUnder(entries, 0)).toEqual([article, created]);
		});

		it("returns the section with the articles the change touched, not the ones it created", () => {
			expect(getRestoreState(section, context(), rowsUnder(entries, 0))).toEqual({
				kind: "enabled",
				items: [
					{ old: "a/_index.md", new: "a/_index.md" },
					{ old: "a/b.md", new: "a/b.md" },
				],
			});
		});

		it("is off when one of its articles has unpublished changes", () => {
			const state = getRestoreState(
				section,
				context({ isUnpublished: (p) => p === "a/b.md" }),
				rowsUnder(entries, 0),
			);
			expect(state).toEqual({ kind: "disabled", reason: "unpublished" });
		});
	});

	it("brings back the section pages an article needs, nearest first", () => {
		expect(sectionPagesOf("a/b/c.md")).toEqual(["a/b/_index.md", "a/_index.md"]);
		expect(sectionPagesOf("a/b/_index.md")).toEqual(["a/_index.md"]);
		expect(sectionPagesOf("top.md")).toEqual([]);
	});
});
