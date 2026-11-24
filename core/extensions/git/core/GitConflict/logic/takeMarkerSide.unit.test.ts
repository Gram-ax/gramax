import takeMarkerSide from "@ext/git/core/GitConflict/logic/takeMarkerSide";

describe("takeMarkerSide", () => {
	const conflict = (mine: string, incoming: string) =>
		`before\n<<<<<<< HEAD\n${mine}\n=======\n${incoming}\n>>>>>>> topic\nafter\n`;

	test("takes the side the labels say is mine", () => {
		expect(takeMarkerSide(conflict("mine", "incoming"), "mine")).toBe("before\nmine\nafter\n");
		expect(takeMarkerSide(conflict("mine", "incoming"), "incoming")).toBe("before\nincoming\nafter\n");
	});

	test("reads a stash replay by its labels, not by position", () => {
		const raw = "<<<<<<< Updated upstream\nincoming\n=======\nmine\n>>>>>>> Stashed changes\n";

		expect(takeMarkerSide(raw, "mine")).toBe("mine\n");
	});

	test("keeps a side that carries a line of its own equals signs", () => {
		const raw = conflict("Title\n========\nmine body", "incoming");

		expect(takeMarkerSide(raw, "mine")).toBe("before\nTitle\n========\nmine body\nafter\n");
	});

	test("keeps a side whose prose merely ends in seven equals signs", () => {
		expect(takeMarkerSide(conflict("foo =======\nmine body", "incoming"), "mine")).toBe(
			"before\nfoo =======\nmine body\nafter\n",
		);
	});

	test("drops the base section with the side that is not chosen", () => {
		const raw = "<<<<<<< HEAD\nmine\n||||||| base\nbase\n=======\nincoming\n>>>>>>> topic\n";

		expect(takeMarkerSide(raw, "mine")).toBe("mine\n");
		expect(takeMarkerSide(raw, "incoming")).toBe("incoming\n");
	});

	test("answers every conflict in the file", () => {
		const raw = `${conflict("a mine", "a incoming")}${conflict("b mine", "b incoming")}`;

		expect(takeMarkerSide(raw, "mine")).toBe("before\na mine\nafter\nbefore\nb mine\nafter\n");
	});
});
