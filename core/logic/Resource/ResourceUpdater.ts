import Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import type ArticleRelations from "@core/Resource/ArticleRelations";
import type ResourceMovements from "@core/Resource/models/ResourceMovements";
import { canonicalResource } from "@core/Resource/ResourceManager";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import { Level, span, trace } from "@ext/loggers/opentelemetry";
import ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import type { JSONContent } from "@tiptap/core";
import type MarkdownFormatter from "../../extensions/markdown/core/edit/logic/Formatter/Formatter";
import type MarkdownParser from "../../extensions/markdown/core/Parser/Parser";
import type ParserContextFactory from "../../extensions/markdown/core/Parser/ParserContext/ParserContextFactory";
import type Context from "../Context/Context";
import type { Article } from "../FileStructue/Article/Article";
import parseContent from "../FileStructue/Article/parseContent";

export default class ResourceUpdater {
	constructor(
		private _rc: Context,
		private _catalog: ReadonlyCatalog,
		private _parser: MarkdownParser,
		private _parserContextFactory: ParserContextFactory,
		private _formatter: MarkdownFormatter,
		private _relations: ArticleRelations,
	) {}

	@trace({ level: Level.Internal })
	async updateOtherArticles(oldPath: Path, absoluteNewBasePath: Path, innerRefs?: ItemRef[]) {
		await this.updateOtherArticlesBatch([{ oldPath, newPath: absoluteNewBasePath }], innerRefs);
	}

	@trace({ level: Level.Internal })
	async updateOtherArticlesBatch(movements: { oldPath: Path; newPath: Path }[], innerRefs?: ItemRef[]) {
		if (!movements.length) return;

		const movementMap = new Map(movements.map((m) => [m.oldPath.value, m.newPath]));

		const others = this._catalog
			.getContentItems()
			.filter((item) => !innerRefs?.some((ref) => ref.path.compare(item.ref.path)));
		const parse = async (item: Article) => {
			await this._parseUnlessBroken(item);
		};
		const itemsToUpdate = await this._relations.linking(
			this._catalog,
			new Set(movementMap.keys()),
			parse,
			others,
			true,
		);

		for (const item of itemsToUpdate) {
			if (!(await this._parseUnlessBroken(item))) continue;

			await item.parsedContent.write(async (p) => {
				if (!p) return p;
				const links = p.parsedContext.getLinkManager();
				const newPathOf = (resource: Path) => {
					const newPath = movementMap.get(links.getAbsolutePath(resource).value);
					return newPath ? item.ref.path.getRelativePath(newPath) : null;
				};
				const rewritten = await this._rewritten(item, p.tree, links.resources, newPathOf);
				if (!rewritten) return p;
				p.tree = rewritten.tree;
				await item.updateContent(rewritten.markdown, false);
				return null;
			});
		}
	}

	/**
	 * Parses, before a move, the articles linking to what moves. A link without an extension resolves against the
	 * articles there are: parsed after the move it no longer finds its target, and is not rewritten.
	 */
	@trace({ level: Level.Internal })
	async parseLinkingTo(paths: Set<string>): Promise<void> {
		const parse = async (item: Article) => {
			await this._parseUnlessBroken(item);
		};
		for (const item of await this._relations.linking(this._catalog, paths, parse)) await parse(item);
	}

	/** Whether the article parsed: one whose text the parser refuses keeps its links as written. */
	private async _parseUnlessBroken(item: Article): Promise<boolean> {
		try {
			await parseContent(item, this._catalog, this._rc, this._parser, this._parserContextFactory);
			return true;
		} catch (e) {
			if (!(e instanceof ParseError)) throw e;
			span()?.addEvent("updateOtherArticles-parseContentFailed", { path: item.ref.path.value });
			return false;
		}
	}

	/**
	 * Points the articles' pictures, diagrams and attachments at the files' new places, keyed by the absolute old
	 * path. Throws when an article refuses the write, so that the caller keeps the original file.
	 */
	@trace({ level: Level.Internal })
	async moveResources(articles: Article[], movements: Map<string, Path>) {
		for (const item of articles) {
			await parseContent(item, this._catalog, this._rc, this._parser, this._parserContextFactory);
			let markdown: string | null = null;
			await item.parsedContent.write(async (p) => {
				if (!p) return p;
				const resources = p.parsedContext.getResourceManager();
				const newPathOf = (resource: Path) => {
					const newPath = movements.get(canonicalResource(resources.getAbsolutePath(resource)));
					// "./../b/x.png" -> "../b/x.png": the way people write it.
					return newPath
						? new Path(item.ref.path.getRelativePath(newPath).value.replace(/^\.\/(?=\.\.\/)/, ""))
						: null;
				};
				markdown = (await this._rewritten(item, p.tree, resources.resources, newPathOf))?.markdown ?? null;
				return null;
			});
			if (markdown !== null) await item.editContent(markdown);
		}
	}

	/** The tree and markdown with each moved resource at `newPathOf` it; `null` -- none of them moved. */
	private async _rewritten(
		item: Article,
		tree: JSONContent,
		resources: Path[],
		newPathOf: (resource: Path) => Path | null,
	): Promise<{ tree: JSONContent; markdown: string } | null> {
		const oldResources: Path[] = [];
		const newResources: Path[] = [];
		for (const resource of resources) {
			const newPath = newPathOf(resource);
			if (!newPath) continue;
			oldResources.push(resource);
			newResources.push(newPath);
		}
		if (!oldResources.length) return null;

		const newTree = this._updateTree(tree, { oldResources, newResources });
		const context = await this._parserContextFactory.fromArticle(
			item,
			this._catalog,
			convertContentToUiLanguage(this._rc.contentLanguage),
		);
		return { tree: newTree, markdown: await this._formatter.render(newTree, context) };
	}

	@trace({ level: Level.Internal })
	async update(oldArticle: Article, newArticle: Article, innerRefs?: ItemRef[]) {
		try {
			await parseContent(oldArticle, this._catalog, this._rc, this._parser, this._parserContextFactory);
		} catch (e) {
			if (e instanceof ParseError) return;
			throw e;
		}

		if (await oldArticle?.parsedContent.isNull()) return;

		// The parse lifts a leading heading out of the body. The new item was read before that lift.
		if (!newArticle.titleInFrontmatter && oldArticle.props.title) newArticle.props.title = oldArticle.props.title;

		await oldArticle.parsedContent.write(async (p) => {
			const resourceManager = p.parsedContext.getResourceManager();
			const linkManager = p.parsedContext.getLinkManager();

			const newResourceBasePath = this._catalog.basePath.subDirectory(newArticle.ref.path.parentDirectoryPath);

			const resourceMovements = {
				oldResources: resourceManager.setNewBasePath(newResourceBasePath).oldResources,
				newResources: (await resourceManager.move(oldArticle.ref.path, newArticle.ref.path)).newResources,
			};

			const linkMovements = linkManager.setNewBasePath(
				newResourceBasePath,
				innerRefs?.map((pathToMove) => pathToMove.path),
			);

			const allMovements = {
				oldResources: [...resourceMovements.oldResources, ...linkMovements.oldResources],
				newResources: [...resourceMovements.newResources, ...linkMovements.newResources],
			};

			const newTree = this._updateTree(p.tree, allMovements);

			const context = await this._parserContextFactory.fromArticle(
				newArticle,
				this._catalog,
				convertContentToUiLanguage(this._rc.contentLanguage || this._catalog.props.language),
			);
			const markdown = await this._formatter.render(newTree, context);
			await newArticle.updateContent(markdown, false);
			return p;
		});
	}

	private _updateTree(tree: JSONContent, moveResources: ResourceMovements): JSONContent {
		let strTree = JSON.stringify(tree);

		moveResources.oldResources.forEach((resource, idx) => {
			strTree = strTree.replaceAll(`"${resource.value}"`, `"${moveResources.newResources[idx].value}"`);
		});
		return JSON.parse(strTree) as JSONContent;
	}
}
