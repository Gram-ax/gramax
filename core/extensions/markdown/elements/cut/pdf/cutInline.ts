import { BASE_CONFIG } from "@ext/pdfExport/config";
import { parseInlineContent } from "@ext/pdfExport/utils/parseInlineContent";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const cutInlineHandler = async (node: JSONContent): Promise<ContentText[]> => {
	const contentPromises = parseInlineContent(node);

	const resolvedContent = await Promise.all(contentPromises);

	return resolvedContent.flat().map((item) => ({
		...item,
		lineHeight: 1,
		fontSize: BASE_CONFIG.FONT_SIZE * 0.725,
	}));
};
