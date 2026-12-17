import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import Parser from "@ext/markdown/core/Parser/Parser";
import getComponentsHTML from "@ext/markdown/core/render/components/getComponents/getComponentsHTML";
import { getDiagramTypeByExtension } from "@ext/markdown/elements/diagrams/logic/diagramDescriptors";
import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const read = async (markdown: string): Promise<JSONContent> => await new Parser().editParse(markdown);
const write = async (tree: JSONContent): Promise<string> => await new MarkdownFormatter().render(tree);

const parserContext = {
	getCatalog: () => ({ name: "catalog" }),
	getArticle: () => ({ logicPath: "article" }),
	getBasePath: () => ({ value: "" }),
} as never;

describe("A salt block in the article", () => {
	test("is read as a UI mockup", async () => {
		const [node] = (await read("```salt\n{+\n  [OK]\n}\n```")).content;
		expect(node.type).toBe("diagrams");
		expect(node.attrs).toMatchObject({ diagramName: "Salt", content: "{+\n  [OK]\n}" });
	});

	test.each([
		"```salt\n{+\n  [OK]\n}\n```",
		"```salt {scale=420px}\n{+\n  [OK]\n}\n```",
		'```salt {title="Окно публикации" scale=420px}\n{+\n  [OK]\n}\n```',
	])("is written back as it was: %s", async (markdown) => {
		expect(await write(await read(markdown))).toBe(markdown);
	});

	test("is never taken for a file next to the article", () => {
		expect(getDiagramTypeByExtension("salt")).toBeNull();
		expect(getDiagramTypeByExtension("mermaid")).toBe("Mermaid");
	});

	test("is a placeholder in the public HTML of the article, not a rendering error", () => {
		const diagrams = getComponentsHTML("requestURL.com", parserContext).diagrams as (props: unknown) => ReactNode;
		const html = diagrams({
			diagramName: "Salt" as never,
			content: "[OK]",
			title: "",
		});
		const markup = renderToStaticMarkup(html);
		expect(markup).toContain("<salt");
		expect(markup).not.toContain("Error rendering component");
	});
});
