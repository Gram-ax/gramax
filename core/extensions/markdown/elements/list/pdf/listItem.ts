import { readChildren } from "@ext/markdown/core/render/logic/readContent";
import { BASE_CONFIG } from "@ext/pdfExport/config";
import { type NodeOptions, parseNodeToPDFContent, type pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import { extractContent } from "@ext/pdfExport/utils/extractTextForCases";
import type { JSONContent } from "@tiptap/core";
import type { Content, ContentStack } from "pdfmake/interfaces";

export const listItemHandler = async (
	node: JSONContent,
	context: pdfRenderContext,
	options: NodeOptions,
	isFirstItem: boolean,
): Promise<ContentStack> => {
	const marginTop = isFirstItem ? 0 : BASE_CONFIG.FONT_SIZE * 0.375;
	const stackContent: Content[] = [];
	const level = options?.level || 0;
	const parentChildren = readChildren(node);

	if (Array.isArray(parentChildren) && parentChildren.length > 0) {
		const firstItem = parentChildren[0];

		if (firstItem?.type !== "p" && firstItem?.type !== "paragraph") {
			const textContent = await extractContent(node, context);

			const cleanedTextContent = textContent.map((item) => {
				const { ...rest } = item;
				return rest;
			});

			stackContent.push({
				text: [{ text: cleanedTextContent }],
				lineHeight: BASE_CONFIG.LINE_HEIGHT,
			});
		} else {
			const nestedLists = await parseNodeToPDFContent(node, context, options);
			stackContent.push(...nestedLists);
		}
	}

	if (stackContent.length === 0) {
		stackContent.push({ text: "\u200B" });
	}

	return {
		stack: stackContent,
		margin: [BASE_CONFIG.FONT_SIZE * 0.125 * level, marginTop, 0, 0],
	};
};
