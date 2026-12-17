import { FRAGMENTS_DIRECTORY, GRAMAX_DIRECTORY } from "@app/config/const";
import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import type { ItemID } from "@ext/articleProvider/models/types";
import type MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import type { JSONContent } from "@tiptap/core";

declare module "@ext/articleProvider/logic/ArticleProvider" {
	export enum ArticleProviders {
		fragment = "fragment",
	}
}

export default class FragmentProvider extends ArticleProvider {
	constructor(fp: FileProvider, fs: FileStructure, catalog: Catalog) {
		super("fragment", fp, fs, catalog, new Path(FRAGMENTS_DIRECTORY));
		this._readWhenAsked(async () => {
			const gramaxSnippetsPath = new Path([this._catalog.basePath.value, GRAMAX_DIRECTORY, "snippets"]);
			await this.readArticles(gramaxSnippetsPath); // legacy: old OPFS storage path
			await this.readArticles();
		});
	}

	/** Articles showing the fragment among those parsed: the others have no parse to drop. */
	private async _parsedShowing(fragmentId: string) {
		const result = [];
		for (const item of this._catalog.getContentItems()) {
			await item.parsedContent.read((p) => {
				if (p?.parsedContext.fragment.has(fragmentId)) result.push(item);
			});
		}

		return result;
	}

	override async remove(
		id: ItemID,
		parser: MarkdownParser,
		parserContextFactory: ParserContextFactory,
		ctx: Context,
		keepResources = false,
	) {
		const article = await this.getArticle(id);

		const articles = await this._parsedShowing(id);
		for (const article of articles) {
			await article.parsedContent.write(() => null);
		}

		if (this._isOldFragment(article.ref.path)) {
			await this._fp.delete(article.ref.path);

			return;
		}

		await super.remove(id, parser, parserContextFactory, ctx, keepResources);
	}

	public async clearArticlesContentWithFragment(fragmentId: string) {
		const articles = await this._parsedShowing(fragmentId);
		for (const article of articles) {
			await article.parsedContent.write(() => null);
		}
	}

	override async updateContent(
		id: ItemID,
		tree: JSONContent,
		formatter: MarkdownFormatter,
		parserContextFactory: ParserContextFactory,
		parser: MarkdownParser,
		ctx: Context,
	) {
		const article = await this.getArticle(id);
		if (!article) return;

		if (this._isOldFragment(article.ref.path)) {
			await this.remove(id, parser, parserContextFactory, ctx);
			await this._fp.delete(article.ref.path);

			await this.create(article.ref.path.name, tree, formatter, parserContextFactory, parser, ctx, article.props);

			return;
		}

		await super.updateContent(id, tree, formatter, parserContextFactory, parser, ctx);
	}

	private _isOldFragment(path: Path) {
		return path.value.includes(`${GRAMAX_DIRECTORY}/snippets`);
	}
}
