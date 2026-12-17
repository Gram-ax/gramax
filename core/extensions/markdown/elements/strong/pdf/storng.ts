import { parseInlineContent } from "@ext/pdfExport/utils/parseInlineContent";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const strongHandler = async (node: JSONContent): Promise<ContentText[]> => {
	const contentPromises = parseInlineContent(node);

	const resolvedContent = await Promise.all(contentPromises);

	return resolvedContent.flat().map((item) => ({
		...item,
		bold: true,
	}));
};
