import { COLOR_CONFIG } from "@ext/pdfExport/config";
import { parseInlineContent } from "@ext/pdfExport/utils/parseInlineContent";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const colorHandler = async (node: JSONContent): Promise<ContentText[]> => {
	const contentPromises = parseInlineContent(node);

	const resolvedContent = await Promise.all(contentPromises);
	const color = node.attrs?.color || COLOR_CONFIG.black;

	return resolvedContent.flat().map((item) => ({
		...item,
		color,
	}));
};
