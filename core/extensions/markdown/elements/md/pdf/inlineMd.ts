import type { RenderableTreeNodes } from "@ext/markdown/core/render/logic/Markdoc";
import type { pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import { extractContent } from "@ext/pdfExport/utils/extractTextForCases";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const inlineMdHandler = async (node: JSONContent, context: pdfRenderContext): Promise<ContentText[]> => {
	const tags = [node.attrs.tag as RenderableTreeNodes].flat();
	const contents = await Promise.all(tags.map((tag) => extractContent(tag, context)));
	return contents.flat();
};
