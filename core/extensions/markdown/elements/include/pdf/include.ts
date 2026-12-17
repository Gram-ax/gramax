import { parseNodeToPDFContent, type pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { Content } from "pdfmake/interfaces";

export const includeHandler = async (node: JSONContent, context: pdfRenderContext): Promise<Content[]> => {
	const content: Content[] = await parseNodeToPDFContent(node, context);

	return content;
};
