import { isTextNode, readChildren } from "@ext/markdown/core/render/logic/readContent";
import { BASE_CONFIG } from "@ext/pdfExport/config";
import { inlineLayouts } from "@ext/pdfExport/layouts";
import type { pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const extractContent = async (node: JSONContent, context: pdfRenderContext): Promise<ContentText[]> => {
	if (isTextNode(node)) {
		return [
			{
				text: node.text,
				preserveLeadingSpaces: true,
				fontSize: BASE_CONFIG.FONT_SIZE * 0.75,
			},
		];
	}

	if (node?.type) {
		const tagName = node.type;

		if (inlineLayouts[tagName]) {
			return inlineLayouts[tagName](node, context);
		}

		const children = readChildren(node);

		if (children && children.length > 0) {
			const childrenContent = await Promise.all(children.map((child) => extractContent(child, context)));

			return childrenContent.flat();
		}

		return [];
	}
};
