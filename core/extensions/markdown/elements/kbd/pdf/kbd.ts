import { BASE_CONFIG, COLOR_CONFIG, FONT_SIZE_COEFFICIENT } from "@ext/pdfExport/config";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const kbdHandler = (node: JSONContent): ContentText[] => {
	const kbdText = node.attrs.text;

	return [
		{
			text: kbdText,
			fontSize: BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT,
			color: COLOR_CONFIG.codeBlock.textColor,
			background: COLOR_CONFIG.codeBlock.fillColor,
			lineHeight: BASE_CONFIG.LINE_HEIGHT,
		},
	];
};
