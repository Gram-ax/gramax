import Path from "@core/FileProvider/Path/Path";
import partitionStagedPaths from "@ext/git/core/GitConflict/logic/partitionStagedPaths";

const path = (value: string) => new Path(value);

const withMarkers = ["<<<<<<< HEAD", "Mine text", "=======", "Incoming text", ">>>>>>> origin/master"].join("\n");
const resolved = "Mine text";

describe("partitionStagedPaths", () => {
	test("holds a file whose body is clean while a property is still disputed", () => {
		const partition = partitionStagedPaths(
			[path("docs/article.md")],
			[{ content: resolved, hasDisputedProperties: true, path: path("docs/article.md"), repoPath: "article.md" }],
		);

		expect(partition.stage).toEqual([]);
		expect(partition.hold.map((file) => file.value)).toEqual(["docs/article.md"]);
		expect(partition.resolved).toEqual([]);
	});

	// The file is whole and unmarked precisely because the other side deleted it: staging it would
	// call the decision made and let the article be published as if nobody had removed it.
	test("holds a file the repository deleted while the reader keeps editing it", () => {
		const partition = partitionStagedPaths(
			[path("docs/article.md")],
			[
				{
					content: resolved,
					hasDisputedProperties: false,
					deletionUndecided: true,
					path: path("docs/article.md"),
					repoPath: "article.md",
				},
			],
		);

		expect(partition.stage).toEqual([]);
		expect(partition.hold.map((file) => file.value)).toEqual(["docs/article.md"]);
		expect(partition.resolved).toEqual([]);
	});

	test("stages a file no conflict is open on", () => {
		const partition = partitionStagedPaths([path("docs/other.md")], []);

		expect(partition.stage.map((file) => file.value)).toEqual(["docs/other.md"]);
		expect(partition.hold).toEqual([]);
		expect(partition.resolved).toEqual([]);
	});

	test("holds back a conflicted file that still carries its markers", () => {
		const partition = partitionStagedPaths(
			[path("docs/article.md")],
			[
				{
					content: withMarkers,
					hasDisputedProperties: false,
					path: path("docs/article.md"),
					repoPath: "article.md",
				},
			],
		);

		expect(partition.stage).toEqual([]);
		expect(partition.hold.map((file) => file.value)).toEqual(["docs/article.md"]);
		expect(partition.resolved).toEqual([]);
	});

	test("stages a conflicted file once the last marker is gone and reports it resolved", () => {
		const partition = partitionStagedPaths(
			[path("docs/article.md")],
			[
				{
					content: resolved,
					hasDisputedProperties: false,
					path: path("docs/article.md"),
					repoPath: "article.md",
				},
			],
		);

		expect(partition.stage.map((file) => file.value)).toEqual(["docs/article.md"]);
		expect(partition.hold).toEqual([]);
		expect(partition.resolved).toEqual(["article.md"]);
	});

	test("half a marker block is not a conflict git can still resolve", () => {
		const partition = partitionStagedPaths(
			[path("docs/article.md")],
			[
				{
					content: "<<<<<<< HEAD\nMine text\n",
					hasDisputedProperties: false,
					path: path("docs/article.md"),
					repoPath: "article.md",
				},
			],
		);

		expect(partition.stage.map((file) => file.value)).toEqual(["docs/article.md"]);
		expect(partition.resolved).toEqual(["article.md"]);
	});

	test("keeps ordinary files moving while a conflict is held", () => {
		const partition = partitionStagedPaths(
			[path("docs/article.md"), path("docs/other.md")],
			[
				{
					content: withMarkers,
					hasDisputedProperties: false,
					path: path("docs/article.md"),
					repoPath: "article.md",
				},
			],
		);

		expect(partition.stage.map((file) => file.value)).toEqual(["docs/other.md"]);
		expect(partition.hold.map((file) => file.value)).toEqual(["docs/article.md"]);
	});
});
