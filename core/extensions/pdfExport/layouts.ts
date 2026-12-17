import { alfaHandler, betaHandler } from "@ext/markdown/elements/alfaBeta/pdf/alfabeta";
import { blockPropertyHandler } from "@ext/markdown/elements/blockProperty/pdf/blockProperty";
import { brHandler } from "@ext/markdown/elements/br/pdf/br";
import { cmdHandler } from "@ext/markdown/elements/cmd/pdf/cmd";
import { codeHandler } from "@ext/markdown/elements/code/pdf/code";
import { codeBlockHandler } from "@ext/markdown/elements/codeBlockLowlight/pdf/code";
import { colorHandler } from "@ext/markdown/elements/color/pdf/color";
import { cutInlineHandler } from "@ext/markdown/elements/cut/pdf/cutInline";
import { diagramdbHandler } from "@ext/markdown/elements/diagramdb/pdf/diagramdb";
import { diagramsPdfLayout } from "@ext/markdown/elements/diagrams/pdf/diagrams";
import { drawioHandler } from "@ext/markdown/elements/drawio/pdf/drawio";
import { emHandler } from "@ext/markdown/elements/em/pdf/em";
import { fragmentCase } from "@ext/markdown/elements/fragment/pdf/fragment";
import { headingHandler } from "@ext/markdown/elements/heading/pdf/heading";
import { highlightHandler } from "@ext/markdown/elements/highlight/pdf/highlight";
import { hrHandler } from "@ext/markdown/elements/hr/pdf/hr";
import { imageHandler } from "@ext/markdown/elements/image/pdf/image";
import { includeHandler } from "@ext/markdown/elements/include/pdf/include";
import { inlineImageHandler } from "@ext/markdown/elements/inlineImage/pdf/inlineImage";
import { inlinePropertyHandler } from "@ext/markdown/elements/inlineProperty/pdf/inlineProperty";
import { issueHandler } from "@ext/markdown/elements/issue/pdf/issue";
import { kbdHandler } from "@ext/markdown/elements/kbd/pdf/kbd";
import { linkHandler } from "@ext/markdown/elements/link/pdf/link";
import { bulletListHandler } from "@ext/markdown/elements/list/pdf/bulletList";
import { listItemHandler } from "@ext/markdown/elements/list/pdf/listItem";
import { orderedListHandler } from "@ext/markdown/elements/list/pdf/orderedList";
import { withMarkdocNodeComponents } from "@ext/markdown/elements/md/model/markdocNodes";
import { moduleHandler } from "@ext/markdown/elements/module/pdf/module";
import { noteHandler } from "@ext/markdown/elements/note/pdf/note";
import { paragraphCase } from "@ext/markdown/elements/paragraph/pdf/paragraph";
import { sourceCommentHandler } from "@ext/markdown/elements/sourceComment/pdf/sourceComment";
import { strikeHandler } from "@ext/markdown/elements/strikethrough/pdf/strike";
import { strongHandler } from "@ext/markdown/elements/strong/pdf/storng";
import { tableCase } from "@ext/markdown/elements/table/pdf/table";
import { tabledbHandler } from "@ext/markdown/elements/tabledb/pdf/tabledb";
import { tabsHandler } from "@ext/markdown/elements/tabs/pdf/tabs";
import { termHandler } from "@ext/markdown/elements/term/pdf/term";
import { videoHandler } from "@ext/markdown/elements/video/pdf/video";
import { viewCase } from "@ext/markdown/elements/view/pdf/view";
import { whoHandler } from "@ext/markdown/elements/whowhen/pdf/whoWhen";

export const inlineLayouts = withMarkdocNodeComponents(
	{
		strong: strongHandler,
		em: emHandler,
		Link: linkHandler,
		link: linkHandler,
		file: linkHandler,
		Code: codeHandler,
		code: codeHandler,
		Color: colorHandler,
		color: colorHandler,
		highlight: highlightHandler,
		Alfa: alfaHandler,
		Beta: betaHandler,
		Who: whoHandler,
		When: whoHandler,
		Issue: issueHandler,
		Kbd: kbdHandler,
		Cmd: cmdHandler,
		Module: moduleHandler,
		Cut: cutInlineHandler,
		cut: cutInlineHandler,
		Term: termHandler,
		s: strikeHandler,
		Br: brHandler,
		br: brHandler,
		hard_break: brHandler,
		"inline-property": inlinePropertyHandler,
		"inline-source-comment": sourceCommentHandler,
		inlineImage: inlineImageHandler,
		// Icon,
		//Formula,
		//Fn
	},
	"inline",
);

export const blockLayouts = withMarkdocNodeComponents(
	{
		p: paragraphCase,
		paragraph: paragraphCase,
		"source-comment": sourceCommentHandler,
		orderedList: orderedListHandler,
		bulletList: bulletListHandler,
		listItem: listItemHandler,
		Heading: headingHandler,
		heading: headingHandler,
		note: noteHandler,
		code_block: codeBlockHandler,
		hr: hrHandler,
		horizontal_rule: hrHandler,
		Video: videoHandler,
		video: videoHandler,
		Image: imageHandler,
		image: imageHandler,
		drawio: drawioHandler,
		Include: includeHandler,
		tabs: tabsHandler,
		tab: tabsHandler,
		table: tableCase,
		fragment: fragmentCase,
		"Db-diagram": diagramdbHandler,
		"Db-table": tabledbHandler,
		diagrams: diagramsPdfLayout,
		view: viewCase,
		"block-property": blockPropertyHandler,
		// cut
		// blockquote
		// 	// "Img-v": imagesWordLayout,
		// 	// "Img-h": imagesWordLayout,
		// 	// See: seeWordLayout,
	},
	"block",
);

export const tableLayoutKeys = ["tableRow", "tableCell"];

export const getPdfExportedKeys = () => {
	return new Set<string>([
		...Object.keys(inlineLayouts),
		...Object.keys(blockLayouts),
		...tableLayoutKeys,
		"tab",
		undefined,
	]);
};
