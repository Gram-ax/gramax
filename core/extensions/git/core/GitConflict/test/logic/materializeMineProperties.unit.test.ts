import materializeMineProperties from "@ext/git/core/GitConflict/logic/materializeMineProperties";

const conflicted = (top: string, bottom: string, topRevision = "HEAD", bottomRevision = "origin/master") =>
	["---", `<<<<<<< ${topRevision}`, top, "=======", bottom, `>>>>>>> ${bottomRevision}`, "---", "", "Body.", ""].join(
		"\n",
	);

const snapshot = "---\ntitle: Snapshot\n---\n\nBody.\n";

describe("materializeMineProperties", () => {
	test("reads the block the reader has when it parses", () => {
		expect(materializeMineProperties("---\ntitle: Mine\n---\n\nBody.\n", snapshot)).toEqual({
			props: { title: "Mine" },
			source: "working-copy",
		});
	});

	// Git wrote both sides into the block, so my side is still in the file: taking the snapshot here
	// would quietly drop everything I changed since the conflict opened.
	test("takes my side out of the markers git wrote into the block", () => {
		expect(materializeMineProperties(conflicted("title: Mine", "title: Theirs"), snapshot)).toEqual({
			props: { title: "Mine" },
			source: "working-copy",
		});
	});

	test("knows which half is mine when the markers come from a stash replay", () => {
		const stashed = conflicted("title: Theirs", "title: Mine", "Updated upstream", "Stashed changes");

		expect(materializeMineProperties(stashed, snapshot)).toEqual({
			props: { title: "Mine" },
			source: "working-copy",
		});
	});

	// Git wraps the whole block when one side removed or rewrote all of it. `matter` does not throw on
	// a file that starts with a marker — it answers "no properties", and taking that answer erases
	// every property the reader has.
	test("takes my side when the markers wrap the property block instead of splitting it", () => {
		const wrapped = [
			"<<<<<<< HEAD",
			"---",
			"order: 1",
			"title: Mine",
			"---",
			"",
			"=======",
			">>>>>>> origin/master",
			"Body.",
			"",
		].join("\n");

		expect(materializeMineProperties(wrapped, snapshot)).toEqual({
			props: { order: 1, title: "Mine" },
			source: "working-copy",
		});
	});

	test("falls back to the frozen side when nothing in the file can be read", () => {
		expect(materializeMineProperties("---\ntitle: [unclosed\n---\n\nBody.\n", snapshot)).toEqual({
			props: { title: "Snapshot" },
			source: "snapshot",
		});
	});

	test("gives nothing when there is no frozen side either", () => {
		expect(materializeMineProperties("---\ntitle: [unclosed\n---\n\nBody.\n", null)).toBeNull();
	});
});
