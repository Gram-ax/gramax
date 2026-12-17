import type { JSONContent } from "@tiptap/react";
import trimEndEmptyParagraphs from "./trimEndEmptyParagraphs";

describe("trimEndEmptyParagraphs", () => {
	it("does not modify empty array", () => {
		const content: JSONContent[] = [];
		const trimmed = trimEndEmptyParagraphs(content);
		expect(trimmed).toEqual([]);
	});

	it("does not modify array without empty paragraphs", () => {
		const content: JSONContent[] = [
			{ type: "paragraph", content: [{ type: "text", text: "Текст" }] },
			{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Заголовок" }] },
		];
		const originalLength = content.length;
		const trimmed = trimEndEmptyParagraphs(content);
		expect(trimmed.length).toBe(originalLength);
		expect(trimmed).toEqual([
			{ type: "paragraph", content: [{ type: "text", text: "Текст" }] },
			{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Заголовок" }] },
		]);
	});

	it("removes one empty paragraph at the end", () => {
		const content: JSONContent[] = [
			{ type: "paragraph", content: [{ type: "text", text: "Текст" }] },
			{ type: "paragraph" },
		];
		const trimmed = trimEndEmptyParagraphs(content);
		expect(trimmed).toEqual([{ type: "paragraph", content: [{ type: "text", text: "Текст" }] }]);
	});

	it("removes multiple empty paragraphs at the end", () => {
		const content: JSONContent[] = [
			{ type: "paragraph", content: [{ type: "text", text: "Текст" }] },
			{ type: "paragraph" },
			{ type: "paragraph", content: [] },
			{ type: "paragraph" },
		];
		const trimmed = trimEndEmptyParagraphs(content);
		expect(trimmed).toEqual([{ type: "paragraph", content: [{ type: "text", text: "Текст" }] }]);
	});

	it("removes all empty paragraphs if array consists only of them", () => {
		const content: JSONContent[] = [
			{ type: "paragraph" },
			{ type: "paragraph", content: [] },
			{ type: "paragraph" },
		];
		const trimmed = trimEndEmptyParagraphs(content);
		expect(trimmed).toEqual([]);
	});

	it("does not remove empty paragraphs in the middle of array", () => {
		const content: JSONContent[] = [
			{ type: "paragraph", content: [{ type: "text", text: "Первый" }] },
			{ type: "paragraph" },
			{ type: "paragraph", content: [{ type: "text", text: "Второй" }] },
		];
		const originalLength = content.length;
		const trimmed = trimEndEmptyParagraphs(content);
		expect(trimmed.length).toBe(originalLength);
		expect(trimmed).toEqual([
			{ type: "paragraph", content: [{ type: "text", text: "Первый" }] },
			{ type: "paragraph" },
			{ type: "paragraph", content: [{ type: "text", text: "Второй" }] },
		]);
	});

	it("does not remove paragraphs with content", () => {
		const content: JSONContent[] = [
			{ type: "paragraph", content: [{ type: "text", text: "Текст" }] },
			{ type: "paragraph", content: [{ type: "text", text: "" }] },
		];
		const trimmed = trimEndEmptyParagraphs(content);
		expect(trimmed.length).toBe(2);
		expect(trimmed[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "Текст" }] });
		expect(trimmed[1]).toEqual({ type: "paragraph", content: [{ type: "text", text: "" }] });
	});

	it("does not remove elements of other types", () => {
		const content: JSONContent[] = [
			{ type: "paragraph", content: [{ type: "text", text: "Текст" }] },
			{ type: "heading", attrs: { level: 1 } },
			{ type: "paragraph" },
		];
		const trimmed = trimEndEmptyParagraphs(content);
		expect(trimmed).toEqual([
			{ type: "paragraph", content: [{ type: "text", text: "Текст" }] },
			{ type: "heading", attrs: { level: 1 } },
		]);
	});

	it("returns undefined for non-array", () => {
		const result1 = trimEndEmptyParagraphs(null as never);
		const result2 = trimEndEmptyParagraphs(undefined as never);
		const result3 = trimEndEmptyParagraphs({} as never);
		const result4 = trimEndEmptyParagraphs("string" as never);

		expect(result1).toBeUndefined();
		expect(result2).toBeUndefined();
		expect(result3).toBeUndefined();
		expect(result4).toBeUndefined();
	});

	it("leaves the given content as it was", () => {
		const content: JSONContent[] = [
			{
				type: "note",
				content: [{ type: "paragraph", content: [{ type: "text", text: "Текст" }] }, { type: "paragraph" }],
			},
			{ type: "paragraph" },
		];
		const before = structuredClone(content);
		trimEndEmptyParagraphs(content);
		expect(content).toEqual(before);
	});

	it("prevents infinite loop with large number of empty paragraphs", () => {
		const content: JSONContent[] = Array(1000).fill({ type: "paragraph" });
		const trimmed = trimEndEmptyParagraphs(content);
		// Should remove at most as many elements as were initially present
		expect(trimmed.length).toBe(0);
	});
});
