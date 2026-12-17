import { parseNodeToPDFContent, type pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { Content } from "pdfmake/interfaces";

export const blockContentFieldHandler = async (node: JSONContent, context: pdfRenderContext): Promise<Content[]> => {
	const results: Content[] = [];

	const content = await parseNodeToPDFContent(node, context);
	results.push({
		text: node.attrs.name,
		bold: true,
		margin: [0, 5],
	});
	results.push(...content);
	results.push({ text: "", margin: [0, 10] });
	return results;
};
