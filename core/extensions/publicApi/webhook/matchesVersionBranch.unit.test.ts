import matchesVersionBranch from "./matchesVersionBranch";

describe("matchesVersionBranch", () => {
	it.each([
		["feature/foo", "feature/*", true],
		["feature/nested/foo", "feature/*", true],
		["unrelated", "feature/*", false],
		["feature/42", "feature/[[:digit:]]*", true],
		["feature/foo", "feature/[[:digit:]]*", false],
		["v1.5", "v1.[0-9]", true],
		["v1.a", "v1.[0-9]", false],
		["v1", "v[!0]", true],
		["v0", "v[!0]", false],
		["v1", "v[^0]", true],
		["feature/a", "feature/?", true],
		["feature/ab", "feature/?", false],
		["feature/é", "feature/?", false],
		["feature/é", "feature/??", true],
		["feature/😀", "feature/??", false],
		["feature/😀", "feature/????", true],
		["feature/ветка", "feature/вет*", true],
		["feature/a", "feature/[a[:nonsense:]]", false],
		["feature/a", "feature/[![:nonsense:]]", false],
		["feature/a", "feature/[[:__proto__:]]", false],
		["feature/a", "feature/[[:ascii:]]", false],
		["feature/z", "feature/[z-a]", true],
		["feature/*", "feature/\\*", true],
		["feature/x", "feature/\\*", false],
		["feature/]", "feature/[]a]", true],
		["feature/foo", "refs/heads/feature/*", true],
		["feature/foo", "refs/remotes/origin/feature/*", true],
		["feature/foo", "refs/tags/feature/*", false],
		["feature/a", "feature/[unclosed", false],
		["feature/a", "feature/\\", false],
	])("matches %s against %s (%p)", (branch, pattern, expected) => {
		expect(matchesVersionBranch(branch, [pattern])).toBe(expected);
	});

	it("matches when any pattern in the list matches", () => {
		expect(matchesVersionBranch("release/2026.11", ["feature/*", "release/*"])).toBe(true);
		expect(matchesVersionBranch("main", ["feature/*", "release/*"])).toBe(false);
		expect(matchesVersionBranch("feature/a", ["feature/[[:unknown:]]", "feature/*"])).toBe(true);
	});
});
