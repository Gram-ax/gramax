import checkout from "./checkout";

describe("branch checkout parameters", () => {
	test.each([
		["master", "master"],
		["test/g", "test/g"],
		["test%2Fg", "test/g"],
		["feature%2Fnested%2Fbranch", "feature/nested/branch"],
		["feature%2F%D0%B2%D0%B5%D1%82%D0%BA%D0%B0", "feature/ветка"],
		["feature%2Ftopic%2Bfix%26part%3D1%23tag", "feature/topic+fix&part=1#tag"],
		["feature%2F100%25", "feature/100%"],
		["feature%2Fliteral%252Fbranch", "feature/literal%2Fbranch"],
	])("decodes %s into the requested branch", (encodedBranch, branch) => {
		const params = checkout.params(
			null,
			{ branch: encodedBranch, catalogName: "catalog", articlePath: "catalog/article.md" },
			undefined,
			undefined,
		);

		expect(params.branch).toBe(branch);
	});
});
