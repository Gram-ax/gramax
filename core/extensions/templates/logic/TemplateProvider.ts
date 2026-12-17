import { TEMPLATES_DIRECTORY } from "@app/config/const";
import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { assertItemChangeable } from "@core/FileStructue/Catalog/CatalogBehavior";
import type FileStructure from "@core/FileStructue/FileStructure";
import type ResourceUpdaterFactory from "@core/Resource/ResourceUpdaterFactory";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import type { ItemID } from "@ext/articleProvider/models/types";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import type { JSONContent } from "@tiptap/core";
import assert from "assert";

declare module "@ext/articleProvider/logic/ArticleProvider" {
	export enum ArticleProviders {
		template = "template",
	}
}

export default class TemplateProvider extends ArticleProvider {
	constructor(fp: FileProvider, fs: FileStructure, catalog: Catalog) {
		super("template", fp, fs, catalog, new Path(TEMPLATES_DIRECTORY));
		this._readWhenAsked();
	}

	public async setArticleAsTemplate(
		articlePath: string,
		templateId: string,
		rc: ResourceUpdaterFactory,
		ctx: Context,
	) {
		const article = this._catalog.findItemByItemPath<Article>(new Path(articlePath));
		assert(article, `article ${articlePath} (templateId: ${templateId}) not found`);

		await article.updateProps({ template: templateId }, rc.withContext(ctx)(this._catalog), this._catalog);
		await article.updateContent("\n\n", true);
	}

	override async updateContent(
		id: ItemID,
		tree: JSONContent,
		formatter: MarkdownFormatter,
		parserContextFactory: ParserContextFactory,
		parser: MarkdownParser,
		ctx: Context,
	) {
		const article = await this._findTemplate(id);

		for (const item of this._catalog.getItems() as Article[]) {
			if (item.props.template === id) {
				await item.updateContent("");
			}
		}

		const context = await parserContextFactory.fromArticle(
			article,
			this._catalog,
			convertContentToUiLanguage(ctx.contentLanguage || this._catalog.props.language),
		);

		const markdown = await formatter.render(tree, context);
		await article.updateContent(markdown);
		await article.parsedContent.write(() => parser.parse(markdown, context));
	}

	public async updateTemplateArticleField(
		articlePath: string,
		field: string,
		content: JSONContent[],
		formatter: MarkdownFormatter,
		resourceUpdaterFactory: ResourceUpdaterFactory,
		parser: MarkdownParser,
		parserContextFactory: ParserContextFactory,
		ctx: Context,
	) {
		const article = this._catalog.findItemByItemPath<Article>(new Path(articlePath));
		assert(article, `article ${articlePath} (field: ${field}) not found`);
		assertItemChangeable(this._catalog, article);

		const context = await parserContextFactory.fromArticle(
			article,
			this._catalog,
			convertContentToUiLanguage(ctx.contentLanguage || this._catalog.props.language),
		);

		const markdown = await formatter.render({ type: "doc", content }, context);

		const props = { ...article.props };

		const fields = [...(props.fields || [])];
		const existField = fields.findIndex((f) => f.name === field);
		if (existField === -1) {
			fields.push({ name: field, value: markdown });
		} else {
			fields[existField] = { ...fields[existField], value: markdown };
		}

		props.fields = fields;

		await this._catalog.updateItemProps(article, props, resourceUpdaterFactory.withContext(ctx));
		await article.parsedContent.write(() => parser.parse(markdown, context));
	}

	public async removeTemplateArticleField(
		articlePath: string,
		field: string,
		resourceUpdaterFactory: ResourceUpdaterFactory,
		ctx: Context,
	) {
		const article = this._catalog.findItemByItemPath<Article>(new Path(articlePath));
		assert(article, `article ${articlePath} (field: ${field}) not found`);
		assertItemChangeable(this._catalog, article);

		const props = { ...article.props };
		if (!props.fields) return;

		const existField = props.fields.findIndex((f) => f.name === field);

		if (existField === -1) return;

		props.fields = props.fields.filter((_, i) => i !== existField);
		await this._catalog.updateItemProps(article, props, resourceUpdaterFactory.withContext(ctx));
	}

	private async _findTemplate(id: ItemID) {
		const article = await this.getArticle(id);
		assert(article, `Template with id ${id} not found`);
		return article;
	}
}
