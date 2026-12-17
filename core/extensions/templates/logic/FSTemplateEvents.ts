import type { EventArgs, UnsubscribeToken } from "@core/Event/EventEmitter";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { Item, ItemEvents } from "@core/FileStructue/Item/Item";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import { defaultLanguage } from "@ext/localization/core/model/Language";
import type MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { editName as BLOCK_PROPERTY } from "@ext/markdown/elements/blockProperty/consts";
import { scanConflictRegions } from "@ext/markdown/elements/gitConflict/logic/conflictMarkers";
import { fillMarkdownTemplate, recursiveFindNode } from "@ext/templates/logic/utils";
import type FileStructure from "../../../logic/FileStructue/FileStructure";
import type { FSEvents } from "../../../logic/FileStructue/FileStructure";

type ItemPreSaveEventArgs = EventArgs<ItemEvents, "item-pre-save"> & { catalog: Catalog };
type ItemGetContentEventArgs = EventArgs<ItemEvents, "item-get-content"> & { catalog: Catalog };

export default class FSTemplateEvents {
	private _parser: MarkdownParser;
	private _formatter: MarkdownFormatter;
	private _parserContextFactory: ParserContextFactory;

	private _refs: UnsubscribeToken[] = [];
	private _itemRefs = new WeakMap<Item, UnsubscribeToken[]>();

	mount(fs: FileStructure): void {
		this._refs.push(fs.events.on("before-item-create", this._onBeforeItemCreate.bind(this)));
		this._refs.push(fs.events.on("item-serialize", this._onItemSerialize.bind(this)));
		this._refs.push(fs.events.on("item-props-updated", this._onItemPropsUpdated.bind(this)));
	}

	withParser(parser: MarkdownParser, formatter: MarkdownFormatter, parserContextFactory: ParserContextFactory): void {
		this._parser = parser;
		this._formatter = formatter;
		this._parserContextFactory = parserContextFactory;
	}

	private async _onItemPropsUpdated({ item, catalog }: EventArgs<FSEvents, "item-props-updated">) {
		if (!item.props.template) return;
		const article = item as Article;
		article.markParseStale();
		const content = await article.getContent();
		if (content) return;

		const mutable = { item };
		this._onBeforeItemCreate({ mutableItem: mutable, catalog });
		await article.updateContent("", true);
	}

	private _onBeforeItemCreate({ catalog, mutableItem }: EventArgs<FSEvents, "before-item-create">) {
		if (!mutableItem.item.props.template) return;
		if (this._itemRefs.has(mutableItem.item)) return;

		this._itemRefs.set(mutableItem.item, [
			mutableItem.item.events.on("item-pre-save", async (args) => {
				await this._onItemPreSave({ ...args, catalog });
			}),
			mutableItem.item.events.on("item-get-content", async (args) => {
				await this._onItemGetContent({ ...args, catalog });
			}),
		]);
	}

	private _onItemSerialize({ mutable }: EventArgs<FSEvents, "item-serialize">) {
		if (mutable.props?.template) {
			mutable.content = "";
		}
	}

	private async _onItemGetContent({ item, mutableContent, catalog }: ItemGetContentEventArgs) {
		if (!item.props?.template || mutableContent.content) return;

		const template = await ArticleProvider.resolve(catalog, "template", item.props.template, undefined, (name) =>
			catalog.articleScopes.addDependent(name, item as Article),
		);
		if (!template) return;

		const content = await template.article.getContent();
		// A conflict in the template is a decision nobody has answered; copied here, git's markers read
		// as prose, in an article that has nothing to resolve them by.
		if (scanConflictRegions(content).length > 0) return;

		mutableContent.content = fillMarkdownTemplate(item.props.fields, item.props.properties, content);
	}

	private async _onItemPreSave({ item, catalog, mutable }: ItemPreSaveEventArgs) {
		if (!mutable.props?.template) return;

		const parserContext = await this._parserContextFactory.fromArticle(item as Article, catalog, defaultLanguage);

		const content = await this._parser.parse(mutable.content, parserContext);

		const nodes = recursiveFindNode(content.tree, BLOCK_PROPERTY);
		const mapNodes = new Map<string, string>();

		for (const node of nodes) {
			const bind = node.attrs.bind;

			if (mapNodes.has(bind)) continue;

			const formatted = await this._formatter.render(node, parserContext);
			mapNodes.set(bind, formatted);
		}

		if (mapNodes.size > 0) {
			const properties = mutable.props.properties || [];

			for (const [bind, formatted] of mapNodes.entries()) {
				const existing = properties.find((p) => p.id === bind);
				if (existing) existing.value = [formatted];
				else properties.push({ id: bind, value: [formatted] });
			}

			mutable.props.properties = properties;
		}
	}
}
