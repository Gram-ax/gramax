import { BASE_CONFIG, COLOR_CONFIG } from "@ext/pdfExport/config";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const whoHandler = (node: JSONContent): ContentText[] => {
	const text = node.attrs.text || "";

	return [
		{
			text: "/",
			color: COLOR_CONFIG.who,
			fontSize: BASE_CONFIG.FONT_SIZE,
		},
		{
			text: `    ${text}   `,
			fontSize: BASE_CONFIG.FONT_SIZE * 0.725,
		},
	];
};
