import { parseGitConflict } from "./gitConflict";

describe("parseGitConflict", () => {
	test("maps stash replay labels back to mine and incoming", () => {
		const raw = "<<<<<<< Updated upstream\nincoming\n=======\nmine\n>>>>>>> Stashed changes";

		expect(parseGitConflict(raw)).toEqual({
			incoming: "incoming",
			incomingLabel: "Updated upstream",
			mine: "mine",
			mineLabel: "Stashed changes",
			raw,
		});
	});

	test("keeps ordinary git merge sides in their written order", () => {
		const raw = "<<<<<<< HEAD\nmine\n=======\nincoming\n>>>>>>> topic";

		expect(parseGitConflict(raw)).toEqual({
			incoming: "incoming",
			incomingLabel: "topic",
			mine: "mine",
			mineLabel: "HEAD",
			raw,
		});
	});

	test("reads the base section a three-way conflict carries", () => {
		const raw = "<<<<<<< HEAD\nmine\n||||||| base\nbase\n=======\nincoming\n>>>>>>> topic";

		expect(parseGitConflict(raw)).toEqual({
			base: "base",
			baseLabel: "base",
			incoming: "incoming",
			incomingLabel: "topic",
			mine: "mine",
			mineLabel: "HEAD",
			raw,
		});
	});

	test("leaves the base out when the conflict was written without one", () => {
		expect(parseGitConflict("<<<<<<< HEAD\nmine\n=======\nincoming\n>>>>>>> topic").base).toBeUndefined();
	});

	test("keeps the base with the side that owns it when the replay is a stash", () => {
		const raw = "<<<<<<< Updated upstream\nincoming\n||||||| base\nbase\n=======\nmine\n>>>>>>> Stashed changes";

		expect(parseGitConflict(raw)).toMatchObject({ base: "base", incoming: "incoming", mine: "mine" });
	});

	test("keeps a side that carries a line of its own equals signs", () => {
		const raw = "<<<<<<< HEAD\nTitle\n========\nmine body\n=======\nincoming\n>>>>>>> topic";

		expect(parseGitConflict(raw)).toMatchObject({ incoming: "incoming", mine: "Title\n========\nmine body" });
	});

	test("keeps a side whose prose merely ends in seven equals signs", () => {
		const raw = "<<<<<<< HEAD\nfoo =======\nmine body\n=======\nincoming\n>>>>>>> topic";

		expect(parseGitConflict(raw)).toMatchObject({ incoming: "incoming", mine: "foo =======\nmine body" });
	});

	test("reads the label git writes on the base section", () => {
		const raw = "<<<<<<< HEAD\nmine\n||||||| merged common ancestors\nbase\n=======\nincoming\n>>>>>>> topic";

		expect(parseGitConflict(raw)).toMatchObject({ base: "base", baseLabel: "merged common ancestors" });
	});

	test("rejects incomplete markers", () => {
		expect(parseGitConflict("<<<<<<< HEAD\nmine")).toBeNull();
	});

	test("maps path-suffixed stash replay labels back to mine and incoming", () => {
		const raw =
			"<<<<<<< Updated upstream:nested/dir/article.md\nincoming\n=======\nmine\n>>>>>>> Stashed changes:dir/article.md";

		expect(parseGitConflict(raw)).toEqual({
			incoming: "incoming",
			incomingLabel: "Updated upstream:nested/dir/article.md",
			mine: "mine",
			mineLabel: "Stashed changes:dir/article.md",
			raw,
		});
	});
});
