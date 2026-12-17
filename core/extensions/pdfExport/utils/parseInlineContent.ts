import { readChildren } from "@ext/markdown/core/render/logic/readContent";
import { extractContent } from "@ext/pdfExport/utils/extractTextForCases";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const parseInlineContent = (node: JSONContent): Promise<ContentText[]>[] => {
	const children = readChildren(node);
	return children.map((child) => extractContent(child, undefined));
};
