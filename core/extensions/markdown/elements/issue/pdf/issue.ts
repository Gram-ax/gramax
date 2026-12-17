import getIssueLink from "@ext/markdown/elements/issue/logic/getIssueLink";
import { BASE_CONFIG, COLOR_CONFIG, FONT_SIZE_COEFFICIENT } from "@ext/pdfExport/config";
import type { JSONContent } from "@tiptap/core";
import type { ContentText } from "pdfmake/interfaces";

export const issueHandler = (node: JSONContent): ContentText[] => {
	const issueText = node.attrs.id;
	const linkUrl = getIssueLink(issueText);

	return [
		{
			text: issueText,
			margin: [0, 2, 2, 0],
			fontSize: BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT,
			color: COLOR_CONFIG.link,
			...(linkUrl.startsWith("http") ? { link: linkUrl } : {}),
			lineHeight: BASE_CONFIG.LINE_HEIGHT,
		},
	];
};
