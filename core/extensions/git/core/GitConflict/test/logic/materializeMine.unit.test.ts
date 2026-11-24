import materializeMine from "@ext/git/core/GitConflict/logic/materializeMine";
import type { JSONContent } from "@tiptap/core";

const paragraph = (text: string): JSONContent => ({ content: [{ text, type: "text" }], type: "paragraph" });

const side = (kind: "mine" | "incoming", blocks: JSONContent[]): JSONContent => ({
	attrs: { author: null, date: null, kind, label: kind === "mine" ? "HEAD" : "origin/master", raw: "" },
	content: blocks,
	type: kind === "mine" ? "gitConflictMineSide" : "gitConflictIncomingSide",
});

const conflict = (resolution: string | null = null): JSONContent => ({
	attrs: { raw: "", resolution },
	content: [side("mine", [paragraph("Mine text")]), side("incoming", [paragraph("Incoming text")])],
	type: "gitConflict",
});

const MARKERS = ["<<<<<<< HEAD", "Mine text", "=======", "Incoming text", ">>>>>>> origin/master"].join("\n");

const texts = (content: JSONContent[] | undefined) =>
	(content ?? []).map((node) => node.content?.map((child) => child.text).join("") ?? "");

const parsing = (tree: JSONContent) => async () => tree;

describe("materializeMine", () => {
	/**
	 * Git counts lines, so it can cut a table in half; the parser then makes a node out of rows, and
	 * projecting it gives a document that no longer matches the file the reader has. The merge loses
	 * every anchor and turns the whole article into one conflict. A marker block that does not stand
	 * on block boundaries is git's, not ours, and the frozen side is the honest answer.
	 */
	test("falls back to the frozen side when a marker block cuts through a block", async () => {
		const cutTable = [
			"| Step | Owner |",
			"| --- | --- |",
			"<<<<<<< Updated upstream",
			"| Review | theirs |",
			"=======",
			"| Review | mine |",
			">>>>>>> Stashed changes",
			"",
			"After the table.",
		].join("\n");
		const snapshot = { content: [paragraph("From the snapshot")], type: "doc" };
		// The real parser does make a node out of the rows, which is the whole trouble.
		const parse = async (markdown: string) =>
			markdown.includes("<<<<<<<") ? { content: [conflict()], type: "doc" } : snapshot;

		const mine = await materializeMine(cutTable, "snapshot markdown", parse);

		expect(mine).toEqual({ doc: snapshot, source: "snapshot" });
	});

	test("keeps the working copy when the marker block stands on block boundaries", async () => {
		const tree = { content: [paragraph("Whatever the parser made"), conflict()], type: "doc" };

		const mine = await materializeMine(`Before.\n\n${MARKERS}\n\nAfter.`, "snapshot markdown", parsing(tree));

		expect(mine?.source).toBe("working-copy");
		expect(texts(mine?.doc.content)).toEqual(["Whatever the parser made", "Mine text"]);
	});

	test("takes the working copy of an article nobody is in conflict over", async () => {
		const tree = { content: [paragraph("Only mine")], type: "doc" };

		const mine = await materializeMine("Only mine", null, parsing(tree));

		expect(mine).toEqual({ doc: tree, source: "working-copy" });
	});

	test("replaces an open conflict with my side and keeps everything edited around it", async () => {
		const tree = {
			content: [paragraph("Edited after the conflict arrived"), conflict(), paragraph("Also edited")],
			type: "doc",
		};

		const mine = await materializeMine(`x\n\n${MARKERS}\n\ny`, "Mine text", parsing(tree));

		expect(mine.source).toBe("working-copy");
		expect(texts(mine.doc.content)).toEqual(["Edited after the conflict arrived", "Mine text", "Also edited"]);
	});

	test("takes the side a resolved conflict already chose", async () => {
		const tree = { content: [conflict("incoming")], type: "doc" };

		const mine = await materializeMine(MARKERS, "Mine text", parsing(tree));

		expect(texts(mine.doc.content)).toEqual(["Incoming text"]);
	});

	test("keeps both sides of a conflict resolved as mine then incoming", async () => {
		const tree = { content: [conflict("mine-incoming")], type: "doc" };

		const mine = await materializeMine(MARKERS, "Mine text", parsing(tree));

		expect(texts(mine.doc.content)).toEqual(["Mine text", "Incoming text"]);
	});

	// Markers the parser did not turn into a node: the file is not something we can project, so the
	// frozen side is the only honest answer.
	test("falls back to the frozen side when markers did not become a node", async () => {
		const tree = { content: [paragraph(MARKERS)], type: "doc" };
		const snapshot = { content: [paragraph("Mine text")], type: "doc" };
		const parse = async (markdown: string) => (markdown === "Mine text" ? snapshot : tree);

		const mine = await materializeMine(MARKERS, "Mine text", parse);

		expect(mine).toEqual({ doc: snapshot, source: "snapshot" });
	});

	test("gives nothing when the markers cannot be projected and no side was frozen", async () => {
		const tree = { content: [paragraph(MARKERS)], type: "doc" };

		expect(await materializeMine(MARKERS, null, parsing(tree))).toBeNull();
	});
});
