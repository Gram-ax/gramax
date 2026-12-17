import docx from "@dynamicImports/docx";
import { WordFontStyles } from "@ext/wordExport/options/wordExportSettings";
import { createContent } from "@ext/wordExport/TextWordGenerator";
import type { WordInlineChild } from "../../../../wordExport/options/WordTypes";
import getIssueLink from "../logic/getIssueLink";

export const issueWordLayout: WordInlineChild = async ({ tag, addOptions }) => {
	const content = await createContent(tag.attrs.id, { ...addOptions, style: WordFontStyles.issue });
	const link = getIssueLink(tag.attrs.id);
	if (!link.startsWith("http")) return [content];
	const { ExternalHyperlink } = await docx();
	return [
		new ExternalHyperlink({
			children: [content],
			link,
		}),
	];
};
