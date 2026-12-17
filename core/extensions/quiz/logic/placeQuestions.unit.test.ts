import type { JSONContent } from "@tiptap/core";
import { placeQuestions } from "./placeQuestions";

const node = (type: string, attrs: Record<string, unknown>, content: JSONContent[] = []): JSONContent => ({
	type,
	attrs,
	content,
});

describe("placeQuestions", () => {
	test("moves the questions of the reader view between their slots and keeps the rest in place", () => {
		const a = node("Question", { id: "a" });
		const b = node("Question", { id: "b" });
		const c = node("Question", { id: "c" });
		const intro = node("p", {});
		const tree = node("article", {}, [intro, a, node("Tabs", {}, [b]), c]);

		const placed = placeQuestions(tree, ["c", "a", "b"]);

		expect(placed.content[0]).toBe(intro);
		expect(placed.content[1]).toBe(c);
		expect(placed.content[2].content[0]).toBe(a);
		expect(placed.content[3]).toBe(b);
	});

	test("moves editor JSON question nodes", () => {
		const a = { type: "question", attrs: { id: "a" }, content: [] };
		const b = { type: "question", attrs: { id: "b" }, content: [] };
		const tree = { type: "doc", content: [a, { type: "paragraph" }, b] };

		expect(placeQuestions(tree, ["b", "a"]).content).toEqual([b, { type: "paragraph" }, a]);
	});

	test("returns the same tree for the document order", () => {
		const tree = node("article", {}, [node("Question", { id: "a" }), node("Question", { id: "b" })]);
		expect(placeQuestions(tree, ["a", "b"])).toBe(tree);
	});
});
