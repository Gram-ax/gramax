import { readChildren } from "@ext/markdown/core/render/logic/readContent";
import { extractContent } from "@ext/pdfExport/utils/extractTextForCases";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const strikeHandler = async (node: JSONContent): Promise<ContentText[]> => {
	const resolvedContent = await Promise.all(readChildren(node).map((child) => extractContent(child, undefined)));

	return resolvedContent.flat().map((item) => ({
		...item,
		decoration: "lineThrough",
	}));
};
