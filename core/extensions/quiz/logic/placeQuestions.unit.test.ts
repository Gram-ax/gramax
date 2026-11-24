// biome-ignore-all lint/style/useNamingConvention: Markdoc tag protocol field
import { placeQuestions } from "./placeQuestions";

const tag = (name: string, attributes: Record<string, unknown>, children: unknown[] = []) => ({
	$$mdtype: "Tag",
	name,
	attributes,
	children,
});

describe("placeQuestions", () => {
	test("moves Markdoc question tags between their slots and keeps the rest in place", () => {
		const a = tag("Question", { id: "a" }, ["A"]);
		const b = tag("Question", { id: "b" }, ["B"]);
		const c = tag("Question", { id: "c" }, ["C"]);
		const intro = tag("p", {}, ["intro"]);
		const tree = tag("article", {}, [intro, a, tag("Tabs", {}, [b]), c]);

		const placed = placeQuestions(tree, ["c", "a", "b"]);

		expect(placed.children[0]).toBe(intro);
		expect(placed.children[1]).toBe(c);
		expect((placed.children[2] as typeof tree).children[0]).toBe(a);
		expect(placed.children[3]).toBe(b);
	});

	test("moves editor JSON question nodes", () => {
		const a = { type: "question", attrs: { id: "a" }, content: [] };
		const b = { type: "question", attrs: { id: "b" }, content: [] };
		const tree = { type: "doc", content: [a, { type: "paragraph" }, b] };

		expect(placeQuestions(tree, ["b", "a"]).content).toEqual([b, { type: "paragraph" }, a]);
	});

	test("returns the same tree for the document order", () => {
		const tree = tag("article", {}, [tag("Question", { id: "a" }), tag("Question", { id: "b" })]);
		expect(placeQuestions(tree, ["a", "b"])).toBe(tree);
	});
});
