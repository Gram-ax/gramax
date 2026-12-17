import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { getStoredQuestionsByContent } from "@ext/markdown/elements/question/render/logic/getStoredQuestionsByContent";
import getTocItems, { getLevelTocItemsByContent } from "@ext/navigation/article/logic/createTocItems";
import { handleDocumentTree } from "@ext/pdfExport/parseNodesPDF";
import RuleProvider from "@ext/rules/RuleProvider";
import buildDocumentTree from "@ext/wordExport/DocumentTree/buildDocumentTree";
import { getExportedKeys } from "@ext/wordExport/layouts";
import type { TitleInfo } from "@ext/wordExport/options/WordTypes";
import { MainWordExport, plainWordExport } from "@ext/wordExport/WordExport";
import { createHash } from "crypto";
import * as docx from "docx";
import JSZip from "jszip";

export const GOLDEN_REQUEST_URL = "https://golden.test";

export interface GoldenOutputs {
	"source.md": string;
	"export.html": string;
	"word.xml": string;
	"pdf.json": string;
	"meta.json": string;
}

const hashDataUrls = (text: string) =>
	text.replace(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, (url) => {
		const digest = createHash("sha1").update(url).digest("hex").slice(0, 12);
		return `data:sha1:${digest}`;
	});

const json = (value: unknown) => `${hashDataUrls(JSON.stringify(value, null, "\t"))}\n`;

/** The PDF export re-encodes each picture, and the encoder's bytes differ between macOS and Linux. */
const withoutPdfImageBytes = (text: string) =>
	text.replace(/"image": "data:([\w/+.-]+);base64,[A-Za-z0-9+/=]+"/g, '"image": "data:$1"');

const failure = (error: unknown) => `!error ${error instanceof Error ? error.message : String(error)}\n`;

const settle = async (make: () => Promise<string> | string) => {
	try {
		return await make();
	} catch (error) {
		return failure(error);
	}
};

const renumberBookmarks = (xml: string) => {
	const ids = new Map<string, number>();
	return xml.replace(/(<w:bookmark(?:Start|End)\b[^>]*?w:id=")(\d+)"/g, (_, head: string, id: string) => {
		if (!ids.has(id)) ids.set(id, ids.size);
		return `${head}${ids.get(id)}"`;
	});
};

const prettyXml = (xml: string) =>
	renumberBookmarks(xml)
		.replace(/\r\n?/g, "\n")
		.replace(/r:id="[^"]+"/g, 'r:id="0"')
		.replace(/\n<\/w:t>/g, "</w:t>")
		.replace(/>\s*</g, ">\n<")
		.trim();

const exportDocumentTree = async (app: Application, catalog: ContextualCatalog, article: Article, ctx: Context) => {
	const titlesMap = new Map<string, TitleInfo>();
	const itemFilters = new RuleProvider(ctx, null).getItemFilters();
	const tree = await buildDocumentTree(
		false,
		false,
		article,
		getExportedKeys(),
		catalog,
		ctx,
		app.parser,
		app.parserContextFactory,
		itemFilters,
		titlesMap,
	);
	return { tree, titlesMap, itemFilters };
};

const renderWord = async (app: Application, catalog: ContextualCatalog, article: Article, ctx: Context) => {
	const { tree, titlesMap, itemFilters } = await exportDocumentTree(app, catalog, article, ctx);
	const document = await new MainWordExport(plainWordExport, titlesMap, catalog, itemFilters, ctx).getDocument(tree);
	const buffer = await docx.Packer.toBuffer(document);
	const xml = (await JSZip.loadAsync(new Uint8Array(buffer))).file("word/document.xml")?.async("string");
	return `${hashDataUrls(prettyXml((await xml) ?? ""))}\n`;
};

const renderPdf = async (app: Application, catalog: ContextualCatalog, article: Article, ctx: Context) => {
	const { tree, titlesMap, itemFilters } = await exportDocumentTree(app, catalog, article, ctx);
	const pdf = JSON.stringify(await handleDocumentTree(tree, titlesMap, catalog, itemFilters), null, "\t");
	return `${hashDataUrls(withoutPdfImageBytes(pdf))}\n`;
};

const collectGoldenOutputs = async (
	app: Application,
	catalog: ContextualCatalog,
	article: Article,
	ctx: Context,
): Promise<GoldenOutputs> => {
	try {
		await parseContent(article, catalog, ctx, app.parser, app.parserContextFactory, GOLDEN_REQUEST_URL);
	} catch (error) {
		const parseFailure = failure(error);
		return {
			"source.md": parseFailure,
			"export.html": parseFailure,
			"word.xml": parseFailure,
			"pdf.json": parseFailure,
			"meta.json": parseFailure,
		};
	}
	const content = await article.parsedContent.read((p) => p);
	const { tree, parsedContext, dependencies } = content;
	const view = tree;

	const meta = {
		toc: getTocItems(getLevelTocItemsByContent(view.content)),
		questions: getStoredQuestionsByContent(view),
		links: parsedContext.getLinkManager().resources.map((path) => path.value),
		resources: parsedContext.getResourceManager().resources.map((path) => path.value),
		dependencies,
	};

	const parsedTree = JSON.stringify(tree);
	const outputs = {
		"source.md": await settle(() => app.formatter.render(tree, parsedContext)),
		"export.html": await settle(() => `${app.parser.getHtml(tree, parsedContext, GOLDEN_REQUEST_URL)}\n`),
		"word.xml": await settle(() => renderWord(app, catalog, article, ctx)),
		"pdf.json": await settle(() => renderPdf(app, catalog, article, ctx)),
		"meta.json": json(meta),
	};
	if (JSON.stringify(tree) !== parsedTree) outputs["meta.json"] += "!the outputs changed the cached tree\n";
	return outputs;
};

export default collectGoldenOutputs;
