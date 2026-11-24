import type Context from "@core/Context/Context";
import type { ItemFilter } from "@core/FileStructue/Catalog/Catalog";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import docx from "@dynamicImports/docx";
import type { ExportParams } from "@ext/export/ExportParams";
import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { createParagraph } from "@ext/wordExport/createParagraph";
import type DocumentTree from "@ext/wordExport/DocumentTree/DocumentTree";
import { generateBookmarkName } from "@ext/wordExport/generateBookmarkName";
import { OrderedListStarts } from "@ext/wordExport/lists/orderedListStarts";
import { styles } from "@ext/wordExport/options/mainStyles";
import type { TitleInfo } from "@ext/wordExport/options/WordTypes";
import { createContent } from "@ext/wordExport/TextWordGenerator";
import type { ISectionOptions, Paragraph } from "docx";
import { getBlockChildren } from "./getBlockChildren";
import { getInlineChildren } from "./getInlineChildren";
import { getWordDocumentStyles } from "./options/wordDocumentStyles";
import { getHeadingStyles } from "./options/wordExportSettings";
import { WordSerializerState } from "./WordExportState";

const MAX_HEADING_LEVEL = 9;

export type WordExportOptions = Pick<ExportParams, "titleNumber" | "articleTitle">;

export const plainWordExport: WordExportOptions = { titleNumber: false };

abstract class WordExport {
	private readonly _orderedListStarts = new OrderedListStarts();

	constructor(
		protected readonly _options: WordExportOptions,
		private readonly _titlesMap: Map<string, TitleInfo>,
		private _catalog: ContextualCatalog<CatalogProps>,
		private _itemsFilter: ItemFilter[],
		private readonly _ctx: Context,
	) {}

	async getDocument(documentTree: DocumentTree) {
		const { Document } = await docx();

		return new Document({
			sections: await this.getSections(documentTree),
			...(await getWordDocumentStyles(this._orderedListStarts.entries())),
			externalStyles: styles,
		});
	}

	async getSections(documentTree: DocumentTree, skipFirstNode = false, combineIntoSingleSection = false) {
		return await this._getDocumentSections(documentTree, skipFirstNode, combineIntoSingleSection);
	}

	protected async _getDocumentSections(
		rootNode: DocumentTree,
		skipFirstNode = false,
		combineIntoSingleSection = false,
	) {
		const sections: ISectionOptions[] = [];
		const combinedChildren: Paragraph[] = [];

		const pushChildren = (children: Paragraph[]) => {
			if (!children.length) return;
			if (combineIntoSingleSection) {
				combinedChildren.push(...children);
			} else {
				sections.push({ children });
			}
		};

		const processNode = async (currentNode: DocumentTree, content = [], skipFirstNode = false) => {
			const withTitle = currentNode !== rootNode || this._options.articleTitle !== false;
			if (!skipFirstNode) content.push(...(await this._parseArticle(currentNode, withTitle)));

			const isEmptyArticle =
				(currentNode.content === "" || (currentNode.content as Tag).children.length < 1) &&
				currentNode.children.length > 0;

			if (isEmptyArticle) {
				await processNode(currentNode.children[0], content);
				currentNode.children.shift();
				for (const child of currentNode.children) await processNode(child);
				return;
			}

			if (content.length) pushChildren(content);

			if (!isEmptyArticle) for (const child of currentNode.children) await processNode(child);
		};

		await processNode(rootNode, [], skipFirstNode);

		if (combineIntoSingleSection && combinedChildren.length) {
			return [{ children: combinedChildren }];
		}

		// A document needs a section even when nothing went into it: Word does not open one without.
		return sections.length ? sections : [{ children: [] }];
	}

	private async _parseArticle(article: DocumentTree, withTitle: boolean) {
		const title = withTitle ? [await this._createTitle(article)] : [];
		if (!article.content || typeof article.content === "string") return title;
		const state = new WordSerializerState(
			getInlineChildren(),
			getBlockChildren(),
			article.parserContext,
			article.resourceManager?.withContext(this._ctx),
			article.linkResourceManager,
			article.language,
			this._titlesMap,
			this._orderedListStarts,
			article.name,
			article.number,
			this._catalog,
			this._itemsFilter,
			this._ctx,
		);

		const contentPromises = article.content.children.map(async (child) => {
			if (child && typeof child !== "string") {
				const renderedBlock = await state.renderBlock(child);
				return renderedBlock ? [].concat(renderedBlock) : [];
			}
			return [];
		});

		const content = (await Promise.all(contentPromises)).flat();

		return [...title, ...content];
	}

	protected abstract _createTitle(article: DocumentTree): Promise<Paragraph>;
}

export class MainWordExport extends WordExport {
	protected _createTitle = async (article: DocumentTree) => {
		const { BookmarkStart, BookmarkEnd } = await docx();
		const headingStyles = await getHeadingStyles();
		const bookmarkId = 1;
		const bookmarkName = generateBookmarkName(article.number, article.name);

		return await createParagraph(
			[
				new BookmarkStart(bookmarkName, bookmarkId),
				await createContent(
					this._options.titleNumber && article.number ? `${article.number} ${article.name}` : article.name,
				),
				new BookmarkEnd(bookmarkId),
			],
			headingStyles[article.level <= MAX_HEADING_LEVEL ? article.level : MAX_HEADING_LEVEL + 1],
		);
	};
}

export default WordExport;
