import type { JSONContent } from "@tiptap/core";
import { commentContent } from "./commentContent";

const marksOf = (nodes: JSONContent[]): string[] =>
	nodes.flatMap((node) => [...(node.marks ?? []).map((mark) => mark.type), ...marksOf(node.content ?? [])]);
const typesOf = (nodes: JSONContent[]): string[] =>
	nodes.flatMap((node) => [node.type ?? "", ...typesOf(node.content ?? [])]);

describe("comment content of the report", () => {
	test("keeps the formatting the portal shows: bold, italic, code, lists and links", async () => {
		const content = await commentContent(
			"**Не нашла** *где* `открыть`\n\n- первый\n- второй\n\n[Условия](https://bank.ru/terms)",
		);

		expect(marksOf(content)).toEqual(expect.arrayContaining(["strong", "em", "code", "link"]));
		expect(typesOf(content)).toEqual(expect.arrayContaining(["bulletList", "listItem"]));
	});

	test("drops what a comment may not hold, as the portal does", async () => {
		const content = await commentContent("[click](javascript:alert(1))");

		expect(marksOf(content)).not.toContain("link");
		expect(JSON.stringify(content)).toContain("click");
	});
});
