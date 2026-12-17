import { parseNodeToPDFContent, type pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { Content } from "pdfmake/interfaces";

export async function fragmentCase(node: JSONContent, context: pdfRenderContext): Promise<Content[]> {
	return await parseNodeToPDFContent(node, context);
}
