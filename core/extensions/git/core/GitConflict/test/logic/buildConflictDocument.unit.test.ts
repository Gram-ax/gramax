import threeWayMerge from "@ext/git/core/Diff/logic/conflicts/threeWayMerge";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import buildConflictDocument from "@ext/git/core/GitConflict/logic/buildConflictDocument";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { JSONContent } from "@tiptap/core";

const schema = getSchema();
const labels = { incoming: "origin/master", mine: "HEAD" };

const doc = (...content: JSONContent[]) => ({ content, type: "doc" });
const p = (text: string) => DocCreator.p(text);

const merge = (base: JSONContent, mine: JSONContent, incoming: JSONContent) => ({
	...threeWayMerge(base, mine, incoming, schema),
	mineFrom: "working-copy" as const,
});

const build = (base: JSONContent, mine: JSONContent, incoming: JSONContent) =>
	buildConflictDocument(merge(base, mine, incoming), labels, schema);

const blockTexts = (content: JSONContent[] | undefined) =>
	(content ?? []).map((node) => schema.nodeFromJSON(node).textContent);

const sideOf = (node: JSONContent, kind: "mine" | "incoming") =>
	node.content?.find((side) => side.attrs?.kind === kind);

describe("buildConflictDocument", () => {
	test("gives back the merged document when nothing is disputed", () => {
		const base = doc(p("First"), p("Second"));
		const built = build(base, doc(p("First, mine"), p("Second")), doc(p("First"), p("Second, incoming")));

		expect(blockTexts(built.content)).toEqual(["First, mine", "Second, incoming"]);
		expect(built.content.some((node) => node.type === "gitConflict")).toBe(false);
	});

	test("wraps the disputed blocks in a conflict node carrying both sides", () => {
		const base = doc(p("First"), p("Second"), p("Third"));
		const built = build(
			base,
			doc(p("First"), p("Second, mine"), p("Third")),
			doc(p("First"), p("Second, incoming"), p("Third")),
		);

		expect(built.content.map((node) => node.type)).toEqual(["paragraph", "gitConflict", "paragraph"]);
		const conflict = built.content[1];
		expect(conflict.attrs).toMatchObject({ resolution: null });
		expect(sideOf(conflict, "mine").attrs).toMatchObject({ kind: "mine", label: "HEAD" });
		expect(blockTexts(sideOf(conflict, "mine").content)).toEqual(["Second, mine"]);
		expect(sideOf(conflict, "incoming").attrs).toMatchObject({ kind: "incoming", label: "origin/master" });
		expect(blockTexts(sideOf(conflict, "incoming").content)).toEqual(["Second, incoming"]);
	});

	test("keeps the blocks around the dispute exactly as the merge left them", () => {
		const base = doc(p("First"), p("Second"), p("Third"), p("Fourth"));
		const built = build(
			base,
			doc(p("First, mine"), p("Second"), p("Third, mine"), p("Fourth")),
			doc(p("First"), p("Second"), p("Third, incoming"), p("Fourth")),
		);

		expect(built.content.map((node) => node.type)).toEqual(["paragraph", "paragraph", "gitConflict", "paragraph"]);
		expect(blockTexts([built.content[0], built.content[1], built.content[3]])).toEqual([
			"First, mine",
			"Second",
			"Fourth",
		]);
	});

	// An insertion has nothing of the base under it: the node goes into the gap both sides filled.
	test("puts a node into the gap two sides both filled", () => {
		const base = doc(p("First"), p("Second"));
		const built = build(
			base,
			doc(p("First"), p("Mine note"), p("Second")),
			doc(p("First"), p("Incoming note"), p("Second")),
		);

		expect(built.content.map((node) => node.type)).toEqual(["paragraph", "gitConflict", "paragraph"]);
		expect(blockTexts(sideOf(built.content[1], "mine").content)).toEqual(["Mine note"]);
		expect(blockTexts(sideOf(built.content[1], "incoming").content)).toEqual(["Incoming note"]);
	});

	test("builds a document the schema accepts", () => {
		const base = doc(p("First"), p("Second"), p("Third"));
		const built = build(
			base,
			doc(p("First"), p("Second, mine"), p("Third")),
			doc(p("First"), p("Second, incoming"), p("Third")),
		);

		expect(() => schema.nodeFromJSON(built).check()).not.toThrow();
	});

	test("flattens pre-existing gitConflict nodes inside disputed sides", () => {
		const nestedConflict: JSONContent = {
			attrs: { raw: "", resolution: null },
			content: [
				{
					attrs: { author: null, date: null, kind: "mine", label: "HEAD", raw: "" },
					content: [p("Nested mine")],
					type: "gitConflictMineSide",
				},
				{
					attrs: { author: null, date: null, kind: "base", label: "", raw: "" },
					content: [p("Nested base")],
					type: "gitConflictBaseSide",
				},
				{
					attrs: { author: null, date: null, kind: "incoming", label: "origin/master", raw: "" },
					content: [p("Nested incoming")],
					type: "gitConflictIncomingSide",
				},
			],
			type: "gitConflict",
		};
		const base = doc(p("First"), p("Second"), p("Third"));
		const built = build(
			base,
			doc(p("First"), nestedConflict, p("Third")),
			doc(p("First"), p("Second, incoming"), p("Third")),
		);

		const conflict = built.content.find((node) => node.type === "gitConflict");
		expect(conflict).toBeDefined();
		expect(sideOf(conflict, "mine")?.content?.some((node) => node.type === "gitConflict")).toBe(false);
		expect(() => schema.nodeFromJSON(built).check()).not.toThrow();
	});

	test("flattens pre-existing gitConflict nodes in untouched non-dispute blocks", () => {
		const staleConflict: JSONContent = {
			attrs: { raw: "", resolution: null },
			content: [
				{
					attrs: { author: null, date: null, kind: "mine", label: "HEAD", raw: "" },
					content: [p("Stale mine")],
					type: "gitConflictMineSide",
				},
				{
					attrs: { author: null, date: null, kind: "base", label: "", raw: "" },
					content: [p("Stale base")],
					type: "gitConflictBaseSide",
				},
				{
					attrs: { author: null, date: null, kind: "incoming", label: "origin/master", raw: "" },
					content: [p("Stale incoming")],
					type: "gitConflictIncomingSide",
				},
			],
			type: "gitConflict",
		};
		const base = doc(staleConflict, p("Second"));
		const built = build(base, doc(staleConflict, p("Second, mine")), doc(staleConflict, p("Second, incoming")));

		expect(built.content.map((node) => node.type)).toEqual(["paragraph", "gitConflict"]);
		expect(blockTexts([built.content[0]])).toEqual(["Stale mine"]);
		expect(() => schema.nodeFromJSON(built).check()).not.toThrow();
	});
});
