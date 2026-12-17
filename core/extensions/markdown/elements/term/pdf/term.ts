import { COLOR_CONFIG } from "@ext/pdfExport/config";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const termHandler = (node: JSONContent): ContentText[] => {
	const tagName = node.attrs.title;
	const tagUrl = node.attrs.url;

	return [
		{
			text: tagName,
			link: tagUrl,
			color: tagUrl ? COLOR_CONFIG.link : undefined,
		},
	];
};
