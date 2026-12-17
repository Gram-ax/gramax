import { makeCitationPlaceholder } from "@ext/serach/types";
import type { JSONContent } from "@tiptap/core";
import chatCitations from "./chatCitations";

const paragraph = (text: string): JSONContent => ({ type: "p", content: [{ type: "text", text }] });

describe("chatCitations", () => {
	it("replaces a placeholder with a ChatLink node", () => {
		const logicPath = "catalog/article-1";
		const relativePath = "./article-1.md";
		const placeholder = makeCitationPlaceholder(1, logicPath, relativePath);
		const transformed = chatCitations(paragraph(`Text before ${placeholder} and after`)).content;

		expect(transformed).toHaveLength(3);
		expect(transformed[0]).toEqual({ type: "text", text: "Text before " });
		expect(transformed[2]).toEqual({ type: "text", text: " and after" });
		expect(transformed[1]).toEqual({
			type: "ChatLink",
			attrs: { index: 1, href: `/${logicPath}`, resourcePath: relativePath },
			content: [{ type: "text", text: "¹↗" }],
		});
	});

	it("leaves text without placeholders as it was", () => {
		const root = paragraph("Just a plain string without placeholders");
		expect(chatCitations(root)).toEqual(root);
	});
});
