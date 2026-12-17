import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { ItemFilter } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { isChildListOnly } from "@ext/export/isChildListOnly";
import { resolveLanguage } from "@ext/localization/core/model/Language";
import { logError } from "@ext/loggers/opentelemetry";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { SystemProperties } from "@ext/properties/models";
import { Display } from "@ext/properties/models/display";
import MarkdownElementsFilter from "@ext/wordExport/MarkdownElementsFilter";
import type { TitleInfo } from "@ext/wordExport/options/WordTypes";
import type { JSONContent } from "@tiptap/core";
import type { DocumentTree } from "./DocumentTree";

const buildDocumentTree = async (
	isCategory: boolean,
	isCatalog: boolean,
	item: Item,
	exportedKeys: Set<string>,
	catalog: ReadonlyCatalog,
	ctx: Context,
	parser: MarkdownParser,
	parserContextFactory: ParserContextFactory,
	filters: ItemFilter[],
	titlesMap: Map<string, TitleInfo>,
	hideChildLinks = false,
	level: number = 0,
	number: string = "",
) => {
	const filter = new MarkdownElementsFilter(exportedKeys);
	const heading: DocumentTree = {
		name: isCatalog ? catalog.props.title : item.getTitle() || catalog.name,
		level: level,
		number: number,
		children: [],
		content: null,
		resourceManager: undefined,
		parserContext: null,
		linkResourceManager: null,
		language: null,
	};

	if (!isCatalog) {
		try {
			await parseContent(item as Article, catalog, ctx, parser, parserContextFactory);
			const hideContent = hideChildLinks && (await isChildListOnly(item));
			const parsedData = await (item as Article).parsedContent.read(async (p) => ({
				content: hideContent ? withoutChildren(p.tree) : filter.getSupportedTree(p.tree),
				resourceManager: p?.parsedContext?.getResourceManager(),
				linkResourceManager: p?.parsedContext?.getLinkManager(),
				parserContext: await parserContextFactory.fromArticle(item as Article, catalog, resolveLanguage()),
			}));

			heading.content = parsedData.content;
			heading.resourceManager = parsedData.resourceManager;
			heading.linkResourceManager = parsedData.linkResourceManager;
			heading.language = parsedData.parserContext.getLanguage();
			heading.parserContext = parsedData.parserContext;
		} catch (error) {
			logError("word-export-heading-failed", error);
		}
	}

	const fileName = item.getFileName();
	if (fileName) {
		titlesMap.set(fileName, { title: heading.name, order: number });
	}

	if (!isCategory && !isCatalog) return heading;

	if (item.type === ItemType.category) {
		heading.children = await Promise.all(
			(item as Category).getFilteredItems(filters, catalog)?.map(async (subItem, index) => {
				return await buildDocumentTree(
					isCategory || isCatalog,
					false,
					subItem as Category,
					exportedKeys,
					catalog,
					ctx,
					parser,
					parserContextFactory,
					filters,
					titlesMap,
					hideChildLinks,
					level + 1,
					`${number}${index + 1}.`,
				);
			}) || [],
		);

		if (!hideChildLinks) heading.content = withViewWhenEmpty(heading.content);
	} else heading.children = [];

	return heading;
};

const withoutChildren = (tree: JSONContent): JSONContent => ({ ...tree, content: [] });

const withViewWhenEmpty = (content: JSONContent): JSONContent => {
	if (typeof content !== "object" || content === null || content.content?.length) return content;
	return {
		...content,
		content: [
			{
				type: "View",
				attrs: {
					defs: [
						{
							name: SystemProperties.hierarchy,
							value: ["none"],
						},
					],
					display: Display.List,
				},
				content: [],
			},
		],
	};
};

export default buildDocumentTree;
