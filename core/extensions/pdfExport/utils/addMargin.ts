import { isTextNode } from "@ext/markdown/core/render/logic/readContent";
import { BASE_CONFIG, HEADING_MARGINS } from "@ext/pdfExport/config";
import { inlineLayouts } from "@ext/wordExport/layouts";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

const MARGIN_CONFIG: { [key: string]: { top?: number; bottom?: number } } = {
	Heading: { top: BASE_CONFIG.FONT_SIZE * 1.5, bottom: BASE_CONFIG.FONT_SIZE * 0.75 },
	heading: { top: BASE_CONFIG.FONT_SIZE * 1.5, bottom: BASE_CONFIG.FONT_SIZE * 0.75 },
	p: { bottom: BASE_CONFIG.FONT_SIZE * 0.9375 },
	paragraph: { bottom: BASE_CONFIG.FONT_SIZE * 0.9375 },
	bulletList: { bottom: BASE_CONFIG.FONT_SIZE * 1.25 },
	orderedList: { bottom: BASE_CONFIG.FONT_SIZE * 1.25 },
	View: { top: BASE_CONFIG.FONT_SIZE * 1.25, bottom: BASE_CONFIG.FONT_SIZE * 1 },
	Fence: { top: BASE_CONFIG.FONT_SIZE * 1, bottom: BASE_CONFIG.FONT_SIZE * 1 },
	hr: { top: BASE_CONFIG.FONT_SIZE * 2, bottom: BASE_CONFIG.FONT_SIZE * 2 },
	horizontal_rule: { top: BASE_CONFIG.FONT_SIZE * 2, bottom: BASE_CONFIG.FONT_SIZE * 2 },
	note: { top: BASE_CONFIG.FONT_SIZE * 1.125, bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	Video: { top: BASE_CONFIG.FONT_SIZE * 1.125, bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	video: { top: BASE_CONFIG.FONT_SIZE * 1.125, bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	Image: { top: BASE_CONFIG.FONT_SIZE * 1.125, bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	image: { top: BASE_CONFIG.FONT_SIZE * 1.125, bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	Drawio: { top: BASE_CONFIG.FONT_SIZE * 1.125, bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	"Plant-uml": { top: BASE_CONFIG.FONT_SIZE * 1.125, bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	Mermaid: { top: BASE_CONFIG.FONT_SIZE * 1.125, bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	Include: { top: BASE_CONFIG.FONT_SIZE * 1.125, bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	Tab: { bottom: BASE_CONFIG.FONT_SIZE * 1.125 },
	Tabs: { top: BASE_CONFIG.FONT_SIZE, bottom: BASE_CONFIG.FONT_SIZE },
	Table: { top: BASE_CONFIG.FONT_SIZE, bottom: BASE_CONFIG.FONT_SIZE },
	...Object.fromEntries(Object.keys(inlineLayouts).map((key) => [key, { bottom: BASE_CONFIG.FONT_SIZE * 0.9375 }])),
};

const isHeading = (type: string) => type === "Heading" || type === "heading";

export function addMargin(prevNode: JSONContent, currentType: string, currentNode?: JSONContent): ContentText | null {
	if (!prevNode) {
		return null;
	}

	const prevIsObject = !isTextNode(prevNode);
	const prevAttributes = prevIsObject ? (prevNode.attrs ?? null) : null;
	const prevName = prevNode.type;
	const currentAttributes = currentNode && !isTextNode(currentNode) ? (currentNode.attrs ?? null) : null;

	const currentMargin =
		isHeading(currentType) && currentAttributes?.level
			? HEADING_MARGINS[`H${currentAttributes.level}`] || { top: 0, bottom: 0 }
			: MARGIN_CONFIG[currentType] || { top: 0, bottom: 0 };

	const prevMargin =
		prevIsObject && isHeading(prevName) && prevAttributes?.level
			? HEADING_MARGINS[`H${prevAttributes.level}`] || { top: 0, bottom: 0 }
			: MARGIN_CONFIG[prevName] || { top: 0, bottom: 0 };

	const topMargin =
		prevIsObject && isHeading(prevName) && prevAttributes?.level
			? Math.max(prevMargin.bottom || 0, currentMargin.top || 0) - BASE_CONFIG.LINE_HEIGHT_MARGIN
			: Math.max(prevMargin.bottom || 0, currentMargin.top || 0) - BASE_CONFIG.LINE_HEIGHT_MARGIN;

	return {
		text: "",
		margin: [0, topMargin, 0, 0],
	};
}
