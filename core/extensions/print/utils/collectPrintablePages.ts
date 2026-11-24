import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { ItemFilter } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { isChildListOnly } from "@ext/export/isChildListOnly";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import type { PrintablePage } from "@ext/print/types";

async function collectPrintablePages(
	item: Item,
	catalog: ReadonlyCatalog,
	ctx: Context,
	filters: ItemFilter[],
	parser: MarkdownParser,
	parserContextFactory: ParserContextFactory,
	pages: PrintablePage[],
	isCategory: boolean,
	isCatalog: boolean,
	setTitleNumber?: boolean,
	hideChildLinks?: boolean,
	isFirstLevel = true,
	titleNumber = "1",
	itemLevel = 1,
) {
	const withChildren = isCategory || isCatalog;
	const itemVisible = filters.every((filter) => filter(item, catalog));
	if (!itemVisible) return;

	const isRootCategory = isCatalog && isFirstLevel;
	try {
		if (!isRootCategory) {
			const title = item.getTitle() || item.getFileName();
			const parsed = await parseContent(item as Article, catalog, ctx, parser, parserContextFactory);
			const hideContent = hideChildLinks && (await isChildListOnly(item));
			const renderTree = parsed?.renderTree as Tag;

			pages.push({
				level: itemLevel,
				title: setTitleNumber ? `${titleNumber}. ${title}` : title,
				content: hideContent && renderTree ? new Tag(renderTree.name, renderTree.attributes, []) : renderTree,
				resources: parsed?.parsedContext?.getResourceManager(),
				itemRefPath: item.ref.path.value,
				logicPath: item.logicPath,
			});
		}
	} catch (error) {
		console.error(`Error parsing content for ${item.ref.path}:`, error);
	}

	if (item.type === ItemType.category && withChildren) {
		const children = (item as Category).getFilteredItems(filters, catalog) || [];

		let idx = !isRootCategory ? 1 : 0;
		for (const child of children) {
			const childNumber = isFirstLevel ? `${idx + 1}` : `${titleNumber}.${idx}`;
			const childLevel = isFirstLevel ? 1 : itemLevel + 1;
			await collectPrintablePages(
				child,
				catalog,
				ctx,
				filters,
				parser,
				parserContextFactory,
				pages,
				withChildren,
				isCatalog,
				setTitleNumber,
				hideChildLinks,
				false,
				childNumber,
				childLevel,
			);
			idx++;
		}
	}
}

export default collectPrintablePages;
