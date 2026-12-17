import threeWayMerge from "@ext/git/core/Diff/logic/conflicts/threeWayMerge";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import { loadThreeWayFixtures } from "@ext/git/core/Diff/logic/test/utils/loadDiffFixtures";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { JSONContent } from "@tiptap/core";

const schema = getSchema();

const doc = (...content: JSONContent[]) => ({ type: "doc", content });
const p = (text: string) => DocCreator.p(text);
const texts = (content: JSONContent[] | undefined) =>
	(content ?? []).map((node) => node.content?.map((child) => child.text).join("") ?? "");

const merge = (base: JSONContent, mine: JSONContent, incoming: JSONContent) =>
	threeWayMerge(base, mine, incoming, schema);

describe("threeWayMerge", () => {
	it("applies edits the two sides made in different paragraphs", () => {
		const base = doc(p("First"), p("Second"));
		const mine = doc(p("First, mine"), p("Second"));
		const incoming = doc(p("First"), p("Second, incoming"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(texts(merged.content)).toEqual(["First, mine", "Second, incoming"]);
	});

	it("asks about a paragraph both sides rewrote", () => {
		const base = doc(p("The release ships in autumn"));
		const mine = doc(p("The release ships on Friday"));
		const incoming = doc(p("The release ships on Monday"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(texts(merged.content)).toEqual(["The release ships in autumn"]);
		expect(conflicts).toHaveLength(1);
		expect(texts(conflicts[0].base)).toEqual(["The release ships in autumn"]);
		expect(texts(conflicts[0].mine)).toEqual(["The release ships on Friday"]);
		expect(texts(conflicts[0].incoming)).toEqual(["The release ships on Monday"]);
	});

	it("applies the same edit once when both sides made it", () => {
		const base = doc(p("First"), p("Second"));
		const mine = doc(p("First, edited"), p("Second"));
		const incoming = doc(p("First, edited"), p("Second"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(texts(merged.content)).toEqual(["First, edited", "Second"]);
	});

	it("applies a deletion the other side left alone", () => {
		const base = doc(p("First"), p("Second"), p("Third"));
		const mine = doc(p("First"), p("Third"));
		const incoming = doc(p("First"), p("Second"), p("Third"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(texts(merged.content)).toEqual(["First", "Third"]);
	});

	it("asks when one side deleted what the other edited", () => {
		const base = doc(p("First"), p("Second"), p("Third"));
		const mine = doc(p("First"), p("Third"));
		const incoming = doc(p("First"), p("Second, incoming"), p("Third"));

		const { conflicts } = merge(base, mine, incoming);

		expect(conflicts).toHaveLength(1);
		expect(texts(conflicts[0].base)).toEqual(["Second"]);
		expect(texts(conflicts[0].mine)).toEqual([]);
		expect(texts(conflicts[0].incoming)).toEqual(["Second, incoming"]);
	});

	it("asks about two different insertions into the same gap", () => {
		const base = doc(p("First"), p("Second"));
		const mine = doc(p("First"), p("Mine"), p("Second"));
		const incoming = doc(p("First"), p("Incoming"), p("Second"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(texts(merged.content)).toEqual(["First", "Second"]);
		expect(conflicts).toHaveLength(1);
		expect(texts(conflicts[0].base)).toEqual([]);
		expect(texts(conflicts[0].mine)).toEqual(["Mine"]);
		expect(texts(conflicts[0].incoming)).toEqual(["Incoming"]);
	});

	it("applies the same insertion into the same gap once", () => {
		const base = doc(p("First"), p("Second"));
		const mine = doc(p("First"), p("Both"), p("Second"));
		const incoming = doc(p("First"), p("Both"), p("Second"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(texts(merged.content)).toEqual(["First", "Both", "Second"]);
	});

	it("applies insertions at the two ends of the document", () => {
		const base = doc(p("First"), p("Second"));
		const mine = doc(p("Before"), p("First"), p("Second"));
		const incoming = doc(p("First"), p("Second"), p("After"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(texts(merged.content)).toEqual(["Before", "First", "Second", "After"]);
	});

	it("says which side is which, whichever way round they arrive", () => {
		const base = doc(p("First"), p("Second"));
		const mine = doc(p("First, mine"), p("Second"));
		const incoming = doc(p("First, incoming"), p("Second"));

		const straight = merge(base, mine, incoming);
		const swapped = merge(base, incoming, mine);

		expect(texts(straight.doc.content)).toEqual(texts(swapped.doc.content));
		expect(texts(straight.conflicts[0].mine)).toEqual(texts(swapped.conflicts[0].incoming));
		expect(texts(straight.conflicts[0].incoming)).toEqual(texts(swapped.conflicts[0].mine));
	});

	it("keeps a list whole when the two sides edited different items", () => {
		const list = (first: string, second: string) => ({
			attrs: { tight: true },
			content: [first, second].map((text) => ({ content: [DocCreator.p(text)], type: "listItem" })),
			type: "bulletList",
		});
		const base = doc(list("One", "Two"), p("After"));
		const mine = doc(list("One, mine", "Two"), p("After"));
		const incoming = doc(list("One", "Two, incoming"), p("After"));

		const { conflicts } = merge(base, mine, incoming);

		// The region is the list, not the item: the engine reports the change on the container, and a
		// conflict that cut into it would leave markers inside a list. Two people editing different
		// items are asked about the whole list — noise, and the cheaper mistake of the two.
		expect(conflicts).toHaveLength(1);
		expect(conflicts[0].base[0].type).toBe("bulletList");
		expect(conflicts[0].mine[0].type).toBe("bulletList");
	});

	it("asks when one side moved the paragraph the other edited", () => {
		const base = doc(p("First"), p("Second"), p("Third"));
		const mine = doc(p("First"), p("Third"), p("Second"));
		const incoming = doc(p("First"), p("Second, incoming"), p("Third"));

		const { conflicts } = merge(base, mine, incoming);

		expect(conflicts).toHaveLength(1);
		expect(texts(conflicts[0].incoming)).toContain("Second, incoming");
	});

	it("leaves the moved paragraph once, inside the dispute, when the other side edited it", () => {
		const base = doc(p("First"), p("Second"), p("Third"));
		const mine = doc(p("First"), p("Third"), p("Second"));
		const incoming = doc(p("First"), p("Second, incoming"), p("Third"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(texts(merged.content)).toEqual(["First", "Second", "Third"]);
		expect(conflicts).toHaveLength(1);
		expect(texts(conflicts[0].mine)).toEqual(["Third", "Second"]);
		expect(texts(conflicts[0].incoming)).toEqual(["Second, incoming", "Third"]);
	});

	it("asks about a swap of two neighbours over an edit of one of them", () => {
		const base = doc(p("First"), p("Second"), p("Third"));
		const mine = doc(p("Second"), p("First"), p("Third"));
		const incoming = doc(p("First"), p("Second, incoming"), p("Third"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(texts(merged.content)).toEqual(["First", "Second", "Third"]);
		expect(conflicts).toHaveLength(1);
	});

	it("leaves the moved paragraph once when the move travelled with an edit of its neighbour", () => {
		const base = doc(p("First"), p("Second"), p("Third"), p("Fourth"));
		const mine = doc(p("First"), p("Third, mine"), p("Fourth"), p("Second"));
		const incoming = doc(p("First"), p("Second, incoming"), p("Third"), p("Fourth"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(texts(merged.content)).toEqual(["First", "Second", "Third", "Fourth"]);
		expect(conflicts).toHaveLength(1);
		expect(texts(conflicts[0].mine)).toEqual(["Third, mine", "Fourth", "Second"]);
	});

	it("carries a move past an edit of another paragraph", () => {
		const base = doc(p("First"), p("Second"), p("Third"));
		const mine = doc(p("Second"), p("First"), p("Third"));
		const incoming = doc(p("First"), p("Second"), p("Third, incoming"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(texts(merged.content)).toEqual(["Second", "First", "Third, incoming"]);
	});

	it("points at the disputed blocks inside the document it returns", () => {
		const base = doc(p("First"), p("Second"), p("Third"));
		const mine = doc(p("First"), p("Second, mine"), p("Third"));
		const incoming = doc(p("First"), p("Second, incoming"), p("Third"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);
		const node = schema.nodeFromJSON(merged);
		const [conflict] = conflicts;

		expect(node.slice(conflict.from, conflict.to).content.child(0).textContent).toBe("Second");
	});
});

describe("threeWayMerge with comments", () => {
	type Inline = string | { comment: string; text: string };

	const para = (...inline: Inline[]): JSONContent => ({
		content: inline.map((item) =>
			typeof item === "string"
				? { text: item, type: "text" }
				: { marks: [{ attrs: { id: item.comment }, type: "comment" }], text: item.text, type: "text" },
		),
		type: "paragraph",
	});
	const orderedList = (...items: JSONContent[]): JSONContent => ({
		attrs: { start: 1, tight: true },
		content: items.map((item) => ({ content: [item], type: "listItem" })),
		type: "orderedList",
	});

	const commentsOf = (merged: JSONContent) => {
		const covered: Record<string, string> = {};
		schema.nodeFromJSON(merged).descendants((node) => {
			for (const mark of node.marks)
				if (mark.type.name === "comment") covered[mark.attrs.id] = (covered[mark.attrs.id] ?? "") + node.text;
		});
		return covered;
	};
	const plainText = (merged: JSONContent) => blockTexts(merged.content);

	it("keeps a comment that is the only change of its side", () => {
		const base = doc(para("First"), para("Second"));
		const mine = doc(para("First"), para({ comment: "c1", text: "Second" }));

		const { doc: merged, conflicts } = merge(base, mine, base);

		expect(conflicts).toEqual([]);
		expect(commentsOf(merged)).toEqual({ c1: "Second" });
	});

	it("keeps a comment of one side next to an edit of the other in another paragraph", () => {
		const base = doc(para("First"), para("Second"));
		const mine = doc(para("First"), para({ comment: "c1", text: "Second" }));
		const incoming = doc(para("First, incoming"), para("Second"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(plainText(merged)).toEqual(["First, incoming", "Second"]);
		expect(commentsOf(merged)).toEqual({ c1: "Second" });
	});

	it("keeps a moved paragraph when the adjacent paragraph gets a comment and an incoming edit", () => {
		const first = para("A");
		const second = para("B");
		const base = doc(first, second, para("C"));
		const mine = doc(second, first, para({ comment: "c1", text: "C" }));
		const incoming = doc(first, second, para("C x"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(plainText(merged)).toEqual(["B", "A", "C x"]);
		expect(commentsOf(merged)).toEqual({ c1: "C" });
	});

	it("keeps the two halves of a move together when the moved paragraph also gets a comment", () => {
		const first = para("A");
		const second = para("B");
		const third = para("C");
		const base = doc(first, second, third);
		const mine = doc(second, para({ comment: "c1", text: "A" }), third);
		const incoming = doc(para("A x"), second, third);

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(plainText(merged)).toEqual(["A", "B", "C"]);
		expect(conflicts).toHaveLength(1);
		expect(blockTexts(conflicts[0].base)).toEqual(["A", "B"]);
		expect(blockTexts(conflicts[0].mine)).toEqual(["B", "A"]);
		expect(blockTexts(conflicts[0].incoming)).toEqual(["A x", "B"]);
		expect(commentsOf(doc(...conflicts[0].mine))).toEqual({ c1: "A" });
	});

	it("keeps both anchors inside the dispute when a commented duplicate paragraph moves", () => {
		const first = para({ comment: "c1", text: "A" });
		const second = para({ comment: "c2", text: "A" });
		const editedSecond = para({ comment: "c2", text: "A x" });
		const between = para("B");
		const end = para("C");
		const base = doc(first, between, second, end);
		const mine = doc(second, first, between, end);
		const incoming = doc(first, between, editedSecond, end);

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(plainText(merged)).toEqual(["A", "B", "A", "C"]);
		expect(conflicts).toHaveLength(1);
		expect(commentsOf(doc(...conflicts[0].incoming))).toEqual({ c1: "A", c2: "A x" });
		expect(commentsOf(doc(...conflicts[0].mine))).toEqual({ c1: "A", c2: "A" });
	});

	it("keeps the comments both sides added to the items of one list", () => {
		const base = doc(orderedList(para("Install the app"), para("Open the catalog"), para("Sync")));
		const mine = doc(
			orderedList(para("Install ", { comment: "mine", text: "the app" }), para("Open the catalog"), para("Sync")),
		);
		const incoming = doc(
			orderedList(para("Install the app"), para("Open the catalog"), para({ comment: "incoming", text: "Sync" })),
		);

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(commentsOf(merged)).toEqual({ incoming: "Sync", mine: "the app" });
	});

	it("keeps the comments both sides added to one paragraph", () => {
		const base = doc(para("The release ships in autumn"));
		const mine = doc(para({ comment: "mine", text: "The release" }, " ships in autumn"));
		const incoming = doc(para("The release ships ", { comment: "incoming", text: "in autumn" }));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(plainText(merged)).toEqual(["The release ships in autumn"]);
		expect(commentsOf(merged)).toEqual({ incoming: "in autumn", mine: "The release" });
	});

	it("applies an edit of one side and keeps the comment of the other on the text that is still there", () => {
		const base = doc(para("The release ships in autumn"));
		const mine = doc(para("The release ships ", { comment: "c1", text: "in autumn" }));
		const incoming = doc(para("The new release ships in autumn"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(plainText(merged)).toEqual(["The new release ships in autumn"]);
		expect(commentsOf(merged)).toEqual({ c1: "in autumn" });
	});

	it("applies an edit that removed the commented words without asking about the comment", () => {
		const base = doc(para("The release ships in autumn"));
		const mine = doc(para("The release ships ", { comment: "c1", text: "in autumn" }));
		const incoming = doc(para("The release ships on Monday"));

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(plainText(merged)).toEqual(["The release ships on Monday"]);
		expect(commentsOf(merged)).toEqual({});
	});

	it("drops a comment one side removed while the other side commented the same paragraph", () => {
		const base = doc(para({ comment: "old", text: "The release" }, " ships in autumn"));
		const mine = doc(para("The release ships in autumn"));
		const incoming = doc(
			para({ comment: "old", text: "The release" }, " ships ", { comment: "new", text: "in autumn" }),
		);

		const { doc: merged, conflicts } = merge(base, mine, incoming);

		expect(conflicts).toEqual([]);
		expect(commentsOf(merged)).toEqual({ new: "in autumn" });
	});

	it("still asks about a paragraph both sides rewrote when one of them also commented it", () => {
		const base = doc(para("The release ships in autumn"));
		const mine = doc(para({ comment: "c1", text: "The release" }, " ships on Friday"));
		const incoming = doc(para("The release ships on Monday"));

		const { conflicts } = merge(base, mine, incoming);

		expect(conflicts).toHaveLength(1);
		expect(commentsOf(doc(...conflicts[0].mine))).toEqual({ c1: "The release" });
	});
});

describe("threeWayMerge across two rounds", () => {
	const base = doc(p("Intro"), p("The release ships in autumn"));
	const mine = doc(p("Intro"), p("The release ships on Friday"));
	const incoming = doc(p("Intro"), p("The release ships on Monday"));

	it("asks about both versions when round two merges against the frozen base", () => {
		const roundOne = merge(base, mine, base);
		expect(roundOne.conflicts).toEqual([]);
		expect(texts(roundOne.doc.content)).toEqual(["Intro", "The release ships on Friday"]);

		const roundTwo = merge(base, mine, incoming);

		expect(texts(roundTwo.conflicts[0]?.mine)).toEqual(["The release ships on Friday"]);
		expect(texts(roundTwo.conflicts[0]?.incoming)).toEqual(["The release ships on Monday"]);
	});

	it("overwrites my version when round two merges against round one's document", () => {
		const recomputedBase = merge(base, mine, base).doc;

		const roundTwo = merge(recomputedBase, mine, incoming);

		// Against a base that already holds my edit, the version that arrived is the only change
		// anyone made: it applies without a word, and my sentence is gone from the result.
		expect(roundTwo.conflicts).toEqual([]);
		expect(texts(roundTwo.doc.content)).toEqual(["Intro", "The release ships on Monday"]);
	});
});

const blockTexts = (content: JSONContent[] | undefined) =>
	(content ?? []).map((node) => schema.nodeFromJSON(node).textContent);

describe.each(loadThreeWayFixtures().map((situation) => [situation.name, situation] as const))(
	"%s",
	(_name, situation) => {
		for (const round of situation.rounds) {
			const run = round.expected.known?.kind === "model" ? it.failing : it;
			run(`${round.name}: ${round.expected.note}`, () => {
				const { doc: merged, conflicts } = threeWayMerge(situation.base, round.mine, round.incoming, schema);

				expect(blockTexts(merged.content)).toEqual(round.expected.merged);
				expect(
					conflicts.map((conflict) => ({
						base: blockTexts(conflict.base),
						incoming: blockTexts(conflict.incoming),
						mine: blockTexts(conflict.mine),
					})),
				).toEqual(
					round.expected.conflicts.map((conflict) => ({
						base: conflict.base,
						incoming: conflict.incoming,
						mine: conflict.mine,
					})),
				);
			});
		}
	},
);
