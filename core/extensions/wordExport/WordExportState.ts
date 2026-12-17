import type Context from "@core/Context/Context";
import type { ItemFilter } from "@core/FileStructue/Catalog/Catalog";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type LinkResourceManager from "@core/Link/LinkResourceManager";
import type ResourceManager from "@core/Resource/ResourceManager";
import docx from "@dynamicImports/docx";
import type UiLanguage from "@ext/localization/core/model/Language";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import { isTextNode, readChildren, readNode } from "@ext/markdown/core/render/logic/readContent";
import { createParagraph } from "@ext/wordExport/createParagraph";
import type { OrderedListStarts } from "@ext/wordExport/lists/orderedListStarts";
import { NON_BREAKING_SPACE } from "@ext/wordExport/options/wordExportSettings";
import { createContent } from "@ext/wordExport/TextWordGenerator";
import type { FileChild } from "@ext/wordExport/types";
import type { JSONContent } from "@tiptap/core";
import type { ParagraphChild } from "docx";
import type { AddOptionsWord, TitleInfo, WordBlockChildren, WordInlineChildren } from "./options/WordTypes";
import { normalizeInlineWhitespace } from "./utils/normalizeInlineWhitespace";

export class WordSerializerState {
	constructor(
		private _inlineConfig: WordInlineChildren,
		private _blockConfig: WordBlockChildren,
		private _parserContext: ParserContext,
		private _resourceManager: ResourceManager,
		private _linkResourceManager: LinkResourceManager,
		private _language: UiLanguage,
		private readonly _titlesMap: Map<string, TitleInfo>,
		private readonly _orderedListStarts: OrderedListStarts,
		private readonly _articleName: string,
		private readonly _order: string,
		private _catalog: ContextualCatalog<CatalogProps>,
		private _itemsFilter: ItemFilter[],
		private readonly _ctx: Context,
	) {}

	async renderInline(parent: JSONContent, addOptions?: AddOptionsWord): Promise<ParagraphChild[]> {
		const paragraphChild = await Promise.all(
			readChildren(parent).map(async (child) => {
				if (!child) return;

				if (isTextNode(child)) {
					if (addOptions?.removeWhiteSpace && !child.text.trim()) return;

					let text = addOptions?.removeWhiteSpace ? normalizeInlineWhitespace(child.text) : child.text;

					if (addOptions?.code) text = NON_BREAKING_SPACE + text + NON_BREAKING_SPACE;
					return await createContent(text, addOptions);
				}

				return this._inlineConfig[child.type]?.({
					state: this,
					tag: child,
					addOptions,
					wordRenderContext: {
						parserContext: this._parserContext,
						resourceManager: this._resourceManager,
						linkResourceManager: this._linkResourceManager,
						language: this._language,
						titlesMap: this._titlesMap,
						orderedListStarts: this._orderedListStarts,
						articleName: this._articleName,
						order: this._order,
						catalog: this._catalog,
						itemsFilter: this._itemsFilter,
						ctx: this._ctx,
					},
				});
			}),
		);

		return paragraphChild.flat().filter((val) => val);
	}

	async renderBlockAsInline(tag: JSONContent) {
		const { TextRun } = await docx();
		const children = readChildren(tag);
		return (
			await Promise.all(
				children.map(async (child, i) => {
					if (!child) return;
					if (isTextNode(child)) return new TextRun(child.text);

					return [
						(await this.renderInline(child)).flat().filter((val) => val),
						...(children.length > 1 && children.length > i + 1 ? [new TextRun({ break: 1 })] : []),
					];
				}),
			)
		)
			.filter((val) => val)
			.flat(2);
	}

	async renderBlock(shown: JSONContent, addOptions?: AddOptionsWord): Promise<FileChild[]> {
		const read = readNode(shown);
		if (read.length !== 1)
			return (await Promise.all(read.map((block) => this.renderBlock(block, addOptions)))).flat();

		const block = read[0];
		const name = block.type;
		if (!this._blockConfig[name] && this._inlineConfig[name])
			return [await createParagraph(await this.renderInline({ type: "paragraph", content: [block] }))];

		return this._blockConfig[name]?.({
			state: this,
			tag: block,
			addOptions,
			wordRenderContext: {
				parserContext: this._parserContext,
				resourceManager: this._resourceManager,
				linkResourceManager: this._linkResourceManager,
				language: this._language,
				titlesMap: this._titlesMap,
				orderedListStarts: this._orderedListStarts,
				articleName: this._articleName,
				order: this._order,
				catalog: this._catalog,
				itemsFilter: this._itemsFilter,
				ctx: this._ctx,
			},
		});
	}
}
