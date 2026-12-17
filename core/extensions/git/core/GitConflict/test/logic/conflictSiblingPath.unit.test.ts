import { collidingSiblingPath, conflictsWithPath } from "@ext/git/core/GitConflict/logic/conflictSiblingPath";

describe("conflictSiblingPath", () => {
	test("maps article paths to category index paths and back symmetrically", () => {
		expect(collidingSiblingPath("foo.md")).toBe("foo/_index.md");
		expect(collidingSiblingPath("dir/sub/foo.md")).toBe("dir/sub/foo/_index.md");
		expect(collidingSiblingPath("foo/_index.md")).toBe("foo.md");
		expect(collidingSiblingPath("dir/sub/foo/_index.md")).toBe("dir/sub/foo.md");
	});

	test("returns null for root index and non-markdown paths", () => {
		expect(collidingSiblingPath("_index.md")).toBeNull();
		expect(collidingSiblingPath("/_index.md")).toBeNull();
		expect(collidingSiblingPath(".md")).toBeNull();
		expect(collidingSiblingPath("dir/.md")).toBeNull();
		expect(collidingSiblingPath("image.png")).toBeNull();
		expect(collidingSiblingPath("foo")).toBeNull();
	});

	test("detects direct and sibling collisions", () => {
		const conflicted = new Set(["foo.md", "nested/bar/_index.md"]);
		expect(conflictsWithPath("foo.md", conflicted)).toBe(true);
		expect(conflictsWithPath("foo/_index.md", conflicted)).toBe(true);
		expect(conflictsWithPath("nested/bar/_index.md", conflicted)).toBe(true);
		expect(conflictsWithPath("nested/bar.md", conflicted)).toBe(true);
		expect(conflictsWithPath("other.md", conflicted)).toBe(false);
		expect(conflictsWithPath("_index.md", conflicted)).toBe(false);
	});
});
