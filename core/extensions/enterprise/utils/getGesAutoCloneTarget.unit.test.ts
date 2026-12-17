import { getGesAutoCloneTarget } from "./getGesAutoCloneTarget";

describe("getGesAutoCloneTarget", () => {
	it("matches the full repository and keeps the branch without query or fragment", () => {
		expect(
			getGesAutoCloneTarget("/team/repo/feature%2Fdocs/-/статья?mode=markdown#раздел", [
				"other/repo",
				"team/repo",
			]),
		).toEqual({ repo: "team/repo", branch: "feature/docs" });
	});

	it("matches an encoded nested group", () => {
		expect(getGesAutoCloneTarget("/org%2Fteam/repo/main/-/article", ["org/team/repo"])).toEqual({
			repo: "org/team/repo",
			branch: "main",
		});
	});

	it("compares the repository as parsed, consistently with matchesLink", () => {
		expect(getGesAutoCloneTarget("/team/repo%2Ddocs/main/-/article", ["team/repo-docs"])).toBeUndefined();
	});

	it.each([
		undefined,
		"/",
		"/gitlab.example/team/repo/main/-/article",
		"/other/repo/main/-/article",
		"/team/repo/main/-/100%",
	])("does not select an automatic clone for %s", (path) =>
		expect(getGesAutoCloneTarget(path, ["team/repo"])).toBeUndefined(),
	);
});
