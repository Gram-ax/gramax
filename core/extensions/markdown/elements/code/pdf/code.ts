import { BASE_CONFIG, FONT_SIZE_COEFFICIENT } from "@ext/pdfExport/config";
import { parseInlineContent } from "@ext/pdfExport/utils/parseInlineContent";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const codeHandler = async (node: JSONContent): Promise<ContentText[]> => {
	const contentPromises = parseInlineContent(node);

	const resolvedContent = await Promise.all(contentPromises);

	return resolvedContent.flat().map((item) => ({
		...item,
		margin: [0, BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT, 0, BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT],
		style: "CODE",
		lineHeight: BASE_CONFIG.LINE_HEIGHT,
		fontSize: BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT,
	}));
};
