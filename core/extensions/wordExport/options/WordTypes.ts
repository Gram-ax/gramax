import type Context from "@core/Context/Context";
import type { ItemFilter } from "@core/FileStructue/Catalog/Catalog";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type LinkResourceManager from "@core/Link/LinkResourceManager";
import type ResourceManager from "@core/Resource/ResourceManager";
import type { ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import type UiLanguage from "@ext/localization/core/model/Language";
import type { OrderedListStarts } from "@ext/wordExport/lists/orderedListStarts";
import type { FileChild } from "@ext/wordExport/types";
import type { JSONContent } from "@tiptap/core";
import type { IParagraphOptions, IRunPropertiesOptions, ParagraphChild } from "docx";
import type ParserContext from "../../markdown/core/Parser/ParserContext/ParserContext";
import type { RenderableTreeNode, Tag } from "../../markdown/core/render/logic/Markdoc";
import type { WordSerializerState } from "../WordExportState";

export type WordBlockChildren = Record<string, WordBlockChild>;

export type WordRenderContext = {
	parserContext?: ParserContext;
	resourceManager?: ResourceManager;
	linkResourceManager?: LinkResourceManager;
	language: UiLanguage;
	titlesMap: Map<string, TitleInfo>;
	orderedListStarts: OrderedListStarts;
	articleName: string;
	order?: string;
	catalog: ContextualCatalog<CatalogProps>;
	itemsFilter: ItemFilter[];
	/** The request the export answers: reading an LFS resource needs it to reach the storage. */
	ctx: Context;
};

export type WordBlockChild<T = Tag | JSONContent> = (params: {
	state: WordSerializerState;
	tag: T;
	addOptions: AddOptionsWord;
	wordRenderContext: WordRenderContext;
}) => Promise<FileChild[]>;

export type WordInlineChildren = Record<string, WordInlineChild>;

export type WordInlineChild = (params: {
	state: WordSerializerState;
	tag: Tag | JSONContent;
	addOptions: AddOptionsWord;
	wordRenderContext: WordRenderContext;
}) => Promise<ParagraphChild[]>;

export type AddOptionsWord = IRunPropertiesOptions &
	TextRunOptions &
	IParagraphOptions &
	CodeOptions &
	TableMaxWidth &
	MaxPictureWidth &
	TableInsideListItem &
	ListContinuationMarker &
	FragmentContentOptions;

export type TextRunOptions = { readonly break?: number; removeWhiteSpace?: boolean };

export interface Article {
	title: string;
	content: RenderableTreeNode;
}

export interface CodeOptions {
	code?: boolean;
}

export interface TableMaxWidth {
	maxTableWidth?: number;
}

export interface MaxPictureWidth {
	maxPictureWidth?: number;
}

export interface ImageDimensions {
	width: number;
	height: number;
}

export interface TitleInfo {
	title: string;
	order: string;
}

export interface TableInsideListItem {
	indent?: number;
}

export interface ListContinuationMarker {
	listContinuation?: boolean;
	listContinuationLevel?: number;
}

export interface FragmentContentOptions {
	fragment?: ResolvedArticle;
}
