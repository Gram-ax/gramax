import type Context from "@core/Context/Context";
import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import generateUniqueID from "@core/utils/generateUniqueID";
import { type Comment, type CommentBlock, type CommentUser, NO_AUTHOR } from "@core-ui/CommentBlock";
import type { GitVersionRange } from "@ext/git/core/model/GitVersion";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import { logError } from "@ext/loggers/opentelemetry";
import getFormatterType from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import CommentsCountCache from "@ext/markdown/elements/comment/edit/logic/caches/CommentsCountCache";
import { CommentsSearchCache } from "@ext/markdown/elements/comment/edit/logic/caches/CommentsSearchCache";
import type { AuthoredCommentsByAuthor } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import linkCreator from "@ext/markdown/elements/link/render/logic/linkCreator";
import { resolveCommentDOMSelector } from "@ext/review/logic/utils/resolveCommentDOMSelector";
import type { ReviewListItem } from "@ext/review/models/ReviewList";
import type { ReviewSearchParams } from "@ext/review/models/ReviewSearchParams";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import type { ItemRefStatus } from "@ext/Watchers/model/ItemStatus";
import type { Workspace } from "@ext/workspace/Workspace";
import type { JSONContent } from "@tiptap/core";
import assert from "assert";
import * as yaml from "js-yaml";
import type FileProvider from "../../../../../../logic/FileProvider/model/FileProvider";
import Path from "../../../../../../logic/FileProvider/Path/Path";

export type CommentData = Record<string, { stringifiedData: CommentBlock<string>; parsedData: CommentBlock }>;
export type PushArticleCommentFn = (value: string, key: string) => void;
type ArticleText = { path: Path; text: string };

class CommentProvider {
	private _assignedComments: Map<string, Set<string>> = new Map();
	private _comments: Map<string, CommentData> = new Map();
	private _writes: Map<string, Promise<unknown>> = new Map();
	private _commentCountCache: CommentsCountCache;
	private _commentSearchCache: CommentsSearchCache;
	// The emitter holds tokens weakly: a dropped one stops the listener after the next GC.
	private readonly _subscriptions: UnsubscribeToken[] = [];

	constructor(
		private _fp: FileProvider,
		private _catalog: Catalog,
		private _useCache: boolean,
	) {
		this._commentCountCache = this._useCache ? new CommentsCountCache(_fp, _catalog, this) : null;
		this._commentSearchCache = this._useCache ? new CommentsSearchCache(_fp, _catalog, this) : null;

		this._subscriptions.push(
			_catalog.events.on("author-resolved", ({ user }) => this.fillMissingAuthors(user)),
			_catalog.events.on("checkout", () => this._onCheckout()),
			_catalog.events.on("sync", () => this._onCheckout()),
			_catalog.events.on("files-changed", ({ items, versions }) => this._onFilesChanged(items, versions)),
			_catalog.events.on("item-moved", ({ from, to }) => this._onItemMoved(from.path, to.path)),
			_catalog.events.on("item-props-updated", ({ ref, item }) => this._onItemMoved(ref.path, item.ref.path)),
		);
	}

	getNewCommentId(): string {
		return generateUniqueID();
	}

	isAssigned(id: string, articlePath: Path): boolean {
		return this._assignedComments.get(articlePath.value)?.has(id) || false;
	}

	async getComments(articlePath: Path): Promise<CommentData> {
		const articlePathString = articlePath.value;
		assert(this._comments.has(articlePathString), "comments must be parsed");
		return this._comments.get(articlePathString);
	}

	async getAllComments(articlePath: Path, context: ParserContext): Promise<Record<string, CommentBlock>> {
		const articlePathString = articlePath.value;
		if (!this._comments.has(articlePathString)) await this._parseComments(articlePath, context);

		const allComments = this._comments.get(articlePathString) ?? {};
		return Object.fromEntries(Object.entries(allComments).map(([id, comment]) => [id, comment.parsedData]));
	}

	async getComment(id: string, articlePath: Path, context?: ParserContext) {
		const articlePathString = articlePath.value;
		if ((!this._comments.has(articlePathString) || !this._comments.get(articlePathString)?.[id]) && context) {
			await this._parseComments(articlePath, context);
		}

		return this._comments.get(articlePathString)?.[id]?.parsedData;
	}

	assignComment(id: string, articlePath: Path) {
		if (!this._assignedComments.has(articlePath.value)) {
			this._assignedComments.set(articlePath.value, new Set());
		}

		this._assignedComments.get(articlePath.value)?.add(id);
	}

	async saveComment(id: string, comment: CommentBlock, articlePath: Path, context: ParserContext) {
		return this._serialize(articlePath, () => this._saveComment(id, comment, articlePath, context));
	}

	/**
	 * Signs the comments left before there was an account. The missing `user` field is the mark, so a
	 * pass that dies halfway is finished by the next one.
	 */
	async fillMissingAuthors(user: CommentUser) {
		if (!user?.mail) return;
		let signed = false;

		for (const article of this._catalog.getContentItems()) {
			await this._serialize(article.ref.path, async () => {
				const comments = await this._read(article.ref.path);
				let filled = false;

				for (const block of Object.values(comments)) {
					for (const comment of [block.comment, ...(block.answers ?? [])]) {
						if (!comment || comment.user) continue;
						comment.user = { mail: user.mail, name: user.name };
						filled = true;
					}
				}

				// `_read` gives an empty map for a file that failed to parse; writing it back would erase the comments
				if (!filled) return;

				await this._write(article.ref.path, comments);
				this._comments.delete(article.ref.path.value);
				signed = true;
			});
		}

		if (!signed) return;
		await Promise.all([this._commentCountCache?.invalidate(), this._commentSearchCache?.invalidate()]);
	}

	private async _saveComment(id: string, comment: CommentBlock, articlePath: Path, context: ParserContext) {
		const articlePathString = articlePath.value;
		if (!this._comments.has(articlePathString)) await this._parseComments(articlePath, context);
		const allComments = this._comments.get(articlePathString);

		allComments[id] = {
			stringifiedData: await this._stringify(comment, context),
			parsedData: comment,
		};

		const allStringifiedComments = Object.fromEntries(
			Object.entries(allComments).map(([id, comment]) => [id, comment.stringifiedData]),
		);
		this._comments.set(articlePathString, allComments);

		await this._write(articlePath, allStringifiedComments);
		await this._commentCountCache?.updateArticle(articlePath, allComments);
		await this._commentSearchCache?.updateArticle(articlePath, allStringifiedComments);
	}

	/** `copyPath` and `articlePath` are workspace file paths, not URL paths. */
	async copyComment(
		id: string,
		copyPath: Path,
		articlePath: Path,
		workspace: Workspace,
		parserContextFactory: ParserContextFactory,
		ctx: Context,
	): Promise<boolean> {
		const copyCatalog = await workspace.getCatalog(workspace.getBaseCatalogByPath(copyPath)?.name, ctx);
		if (!copyCatalog) return false;

		const copyArticle = copyCatalog.findItemByItemPath<Article>(copyPath);
		if (!copyArticle) return false;

		const context = await parserContextFactory.fromArticle(
			copyArticle,
			copyCatalog,
			convertContentToUiLanguage(ctx.contentLanguage || copyCatalog.props.language),
		);

		await copyArticle.parsedContent.write(async () =>
			context.parser.parse(await copyArticle.getContent(), context),
		);
		let newComment = await this.getComment(id, copyArticle.ref.path, context);

		if (!newComment) return false;
		const currentCatalog = await workspace.getCatalog(workspace.getBaseCatalogByPath(articlePath)?.name, ctx);

		const currentArticle = currentCatalog.findItemByItemPath<Article>(articlePath);
		if (!currentArticle) return false;

		const currentContext = await parserContextFactory.fromArticle(
			currentArticle,
			currentCatalog,
			convertContentToUiLanguage(ctx.contentLanguage || currentCatalog.props.language),
		);

		newComment = await this._processLinksInCommentContent(newComment, copyCatalog, context, currentContext);

		await this.saveComment(id, newComment, articlePath, context);
		this._comments.delete(articlePath.value);

		return true;
	}

	async deleteComment(id: string, articlePath: Path) {
		const articlePathString = articlePath.value;
		const allComments = this._comments.get(articlePathString);

		if (!allComments) return;
		if (!allComments[id]) return;

		delete allComments[id];
		this._comments.set(articlePathString, allComments);

		const allStringifiedComments = Object.fromEntries(
			Object.entries(allComments).map(([id, comment]) => [id, comment.stringifiedData]),
		);

		if (Object.keys(allComments).length) await this._write(articlePath, allStringifiedComments);
		else await this._delete(articlePath);
		await this._commentCountCache?.updateArticle(articlePath, allComments);
		await this._commentSearchCache?.updateArticle(articlePath, allStringifiedComments);
	}

	async parseCatalogComments(
		articles: Article[],
		getParserContextFromArticle: (article: Article) => Promise<ParserContext>,
	) {
		await articles.forEachAsync(async (article) => {
			const context = await getParserContextFromArticle(article);
			await this._parseComments(article.ref.path, context);
		});
	}

	async countCommentsRecursively(
		tree: JSONContent,
		articlePath: Path,
		pushArticleComment: PushArticleCommentFn,
		parserContext?: ParserContext,
	) {
		const existedCommentIds = new Set<string>();

		const countCommentsInTree = async (tree: JSONContent) => {
			if (!tree) return;

			const mark = tree.marks?.find?.((m) => m.type === "comment");
			const attrs = tree.attrs;
			const id = attrs?.comment?.id || mark?.attrs?.id;

			if (id) {
				const comment = await this.getComment(id, articlePath, parserContext);
				if (!comment || existedCommentIds.has(id)) return;

				pushArticleComment(comment.comment.user?.mail ?? "", id);
				existedCommentIds.add(id);
			}

			await tree.content?.forEachAsync(countCommentsInTree);
		};

		await countCommentsInTree(tree);
	}

	async searchComments(
		params: ReviewSearchParams,
		parser: MarkdownParser,
		parserContextFactory: ParserContextFactory,
		ctx: Context,
	): Promise<ReviewListItem[]> {
		const byAuthors = await this.getCommentsByAuthors(parser, parserContextFactory, ctx);
		const contextualCatalog = this._catalog.ctx(ctx);
		const result: ReviewListItem[] = [];

		const { searchQuery, pathname, filters } = params;
		const queryLower = searchQuery?.toLowerCase();
		const { authors, afterDate, beforeDate } = filters ?? {};

		const afterMs = afterDate ? new Date(afterDate).getTime() : null;
		const beforeMs = beforeDate ? new Date(beforeDate).getTime() : null;

		const searchCache = await this._commentSearchCache.getSearchCache();

		const pathnameToIds: Record<string, string[]> = {};
		for (const [mail, authorData] of Object.entries(byAuthors)) {
			if (authors?.length && !authors.includes(mail)) continue;
			for (const [p, articleComments] of Object.entries(authorData.pathnames)) {
				if (pathname && p !== pathname) continue;
				if (!pathnameToIds[p]) pathnameToIds[p] = [];
				for (const id of articleComments) {
					if (!pathnameToIds[p].includes(id)) pathnameToIds[p].push(id);
				}
			}
		}

		const articles = contextualCatalog.getContentItems();
		const articleByPathname = new Map<string, Article>();
		const articleLogicPathByPathname = new Map<string, string>();
		await Promise.all(
			articles.map(async (article) => {
				const p = await contextualCatalog.getPathname(article);
				articleByPathname.set(p, article);
				articleLogicPathByPathname.set(p, article.ref.path.value);
			}),
		);

		for (const [p, ids] of Object.entries(pathnameToIds)) {
			const article = articleByPathname.get(p);
			if (!article) continue;

			const logicPath = articleLogicPathByPathname.get(p);
			const articleSearchCache = searchCache?.get(logicPath);

			let filteredIds: string[];
			let cachedRead: Record<string, CommentBlock<string>> = null;

			if (queryLower) {
				if (articleSearchCache) {
					filteredIds = ids.filter((id) => {
						const cached = articleSearchCache.comments.get(id);

						if (!cached) return false;
						if (cached.content.toLowerCase().includes(queryLower)) return true;

						return cached.answers.some((a) => a.content.toLowerCase().includes(queryLower));
					});
				} else {
					cachedRead = await this._read(article.ref.path);
					filteredIds = ids.filter((id) => {
						const block = cachedRead[id];
						if (!block?.comment) return false;

						const content = typeof block.comment.content === "string" ? block.comment.content : "";
						if (content.toLowerCase().includes(queryLower)) return true;

						return (block.answers ?? []).some((a) => {
							const ac = typeof a.content === "string" ? a.content : "";
							return ac.toLowerCase().includes(queryLower);
						});
					});
				}
			} else {
				filteredIds = ids;
			}

			if (!filteredIds.length) continue;

			const stringifiedComments = cachedRead ?? (await this._read(article.ref.path));
			const parserContext = await parserContextFactory.fromArticle(
				article,
				contextualCatalog,
				convertContentToUiLanguage(ctx.contentLanguage || contextualCatalog.props.language),
			);

			for (const id of filteredIds) {
				const raw = stringifiedComments[id];
				if (!raw?.comment) continue;

				if (afterMs || beforeMs) {
					const dateMs = new Date(raw.comment.dateTime).getTime();
					if (afterMs && dateMs < afterMs) continue;
					if (beforeMs && dateMs > beforeMs) continue;
				}

				const parsed = parserContext ? await this._parse(raw, parserContext) : undefined;

				result.push({
					type: "comments",
					id,
					date: raw.comment.dateTime,
					author: { email: raw.comment.user?.mail ?? "", name: raw.comment.user?.name ?? "" },
					pathname: p,
					selector: resolveCommentDOMSelector(id),
					commentBlock: parsed,
				});
			}
		}

		return result;
	}

	async getCommentsByAuthors(
		parser: MarkdownParser,
		parserContextFactory: ParserContextFactory,
		ctx: Context,
		user?: CommentUser,
	): Promise<AuthoredCommentsByAuthor> {
		const result = await this._collectCommentsByAuthors(parser, parserContextFactory, ctx);
		if (!result[NO_AUTHOR.mail] || !user?.mail) return result;

		await this.fillMissingAuthors(user);
		return this._collectCommentsByAuthors(parser, parserContextFactory, ctx);
	}

	private async _collectCommentsByAuthors(
		parser: MarkdownParser,
		parserContextFactory: ParserContextFactory,
		ctx: Context,
	) {
		const contextualCatalog = this._catalog.ctx(ctx);
		const result: AuthoredCommentsByAuthor = {};
		const currentCommentCache = await this._commentCountCache?.getCommentsCache();
		const articles = contextualCatalog.getContentItems();
		const newCommentCache: Record<string, Map<string, string>> = {};
		const newSearchCache: Record<string, Map<string, string>> = {};
		let needSaveCache = false;

		const pushComment = (pathname: string, logicPath: string) => {
			newCommentCache[logicPath] = new Map();
			newSearchCache[logicPath] = new Map();

			const pushArticleComment: PushArticleCommentFn = (mail, id) => {
				if (!result[mail]) result[mail] = { total: 0, pathnames: {} };
				if (!result[mail].pathnames[pathname]) result[mail].pathnames[pathname] = [];
				if (result[mail].pathnames[pathname].every((commentId) => commentId !== id)) {
					newCommentCache[logicPath].set(id, mail);
					newSearchCache[logicPath].set(id, mail);
					result[mail].total++;
					result[mail].pathnames[pathname].push(id);
				}
			};
			return pushArticleComment;
		};

		for (const article of articles) {
			try {
				const articlePath = article.ref.path.value;
				const pathname = await contextualCatalog.getPathname(article);
				const pushArticleComment = pushComment(pathname, articlePath);

				if (currentCommentCache?.has(articlePath)) {
					const articleCache = currentCommentCache?.get(articlePath);
					if (articleCache) {
						articleCache.comments.forEach(pushArticleComment);
						continue;
					}
				}
				needSaveCache = true;
				const parserContext = await parserContextFactory.fromArticle(
					article,
					contextualCatalog,
					convertContentToUiLanguage(ctx.contentLanguage || contextualCatalog.props.language),
				);

				if (await article.parsedContent.isNull()) {
					try {
						const parsedContent = await parser.parse(await article.getContent(), parserContext);
						await article.parsedContent.write(() => parsedContent);
					} catch {
						continue;
					}
				}

				await article.parsedContent.read(async (p) => {
					await this.countCommentsRecursively(p?.tree, article.ref.path, pushArticleComment, parserContext);
				});
			} catch (error) {
				if (!isNotFound(error)) throw error;
			}
		}

		if (needSaveCache) {
			await this._commentCountCache?.updateCatalog(newCommentCache);
			await this._commentSearchCache?.updateCatalogFromFiles(newSearchCache, this._read.bind(this));
		}

		return result;
	}

	getFilePath(articlePath: Path) {
		return new Path([articlePath.parentDirectoryPath.toString(), `${articlePath.name}.comments.yaml`]);
	}

	private async _parse(strCommentBlock: CommentBlock<string>, context: ParserContext): Promise<CommentBlock> {
		if (!strCommentBlock) return;
		if (!Array.isArray(strCommentBlock.answers)) strCommentBlock.answers = [];
		return {
			comment: await this._parseComment(strCommentBlock.comment, context),
			answers: await Promise.all(strCommentBlock.answers.map(async (a) => await this._parseComment(a, context))),
		};
	}

	private async _parseComment(comment: Comment<string>, context: ParserContext): Promise<Comment> {
		return {
			...comment,
			user: comment.user ?? NO_AUTHOR,
			content: (await context.parser.editParse(comment.content, createPrivateParserContext(context))).content,
		};
	}

	private async _stringify(commentBlock: CommentBlock, context: ParserContext): Promise<CommentBlock<string>> {
		if (!Array.isArray(commentBlock.answers)) commentBlock.answers = [];

		const answers = await Promise.all(
			commentBlock.answers.map(async (a) => await this._stringifyComment(a, context)),
		);
		return {
			comment: await this._stringifyComment(commentBlock.comment, context),
			...(answers.length > 0 ? { answers } : {}),
		};
	}

	private async _stringifyComment(comment: Comment, context: ParserContext): Promise<Comment<string>> {
		const { user, ...rest } = comment;
		return {
			...rest,
			// the missing field is what marks a comment left before there was an account
			...(user?.mail ? { user } : {}),
			content: await context.formatter.render({ type: "doc", content: [comment.content] }, context),
		};
	}

	private async _parseComments(articlePath: Path, context: ParserContext) {
		const allComments: CommentData = {};
		for (const [id, comment] of Object.entries(await this._read(articlePath))) {
			allComments[id] = {
				stringifiedData: comment,
				parsedData: await this._parse(comment, context),
			};
		}

		this._comments.set(articlePath.value, allComments);
	}

	private async _read(articlePath: Path): Promise<Record<string, CommentBlock<string>>> {
		if (await this._fp.exists(this.getFilePath(articlePath))) {
			const data = await this._fp.read(this.getFilePath(articlePath));
			let result: { [id: string]: CommentBlock<string> };
			try {
				result = (yaml.load(data) as { [id: string]: CommentBlock<string> }) ?? {};
			} catch (e) {
				logError("comment-file-invalid", e);
				result = {};
			}
			return result;
		}
		return {};
	}

	private async _write(articlePath: Path, strCommentBlocks: Record<string, CommentBlock<string>>) {
		await this._fp.write(this.getFilePath(articlePath), yaml.dump(strCommentBlocks));
	}

	private async _delete(articlePath: Path) {
		if (!(await this._fp.exists(this.getFilePath(articlePath)))) return;
		await this._fp.delete(this.getFilePath(articlePath));
	}

	private async _processLinksInCommentContent(
		commentBlock: CommentBlock,
		copyCatalog: ContextualCatalog,
		context: ParserContext,
		newContext: ParserContext,
	): Promise<CommentBlock> {
		const currentArticle = newContext.getArticle();
		const handleLinks = async (node: JSONContent): Promise<JSONContent> => {
			if (node.marks?.some((mark) => mark.type === "link")) {
				const mark = node.marks.find((mark) => mark.type === "link");
				if (!mark) return node;
				const href = mark.attrs?.href;
				if (!href) return node;

				const parsedPath = RouterPathProvider.parsePath(href);
				const targetArticle = copyCatalog.findArticle(parsedPath.itemLogicPath.join("/"), []);
				if (!targetArticle) return node;

				const newLink = await linkCreator.getLink(
					currentArticle.ref.path.getRelativePath(targetArticle.ref.path).value,
					context,
				);

				return {
					...node,
					marks: [
						...node.marks.filter((mark) => mark.type !== "link"),
						{
							type: "link",
							attrs: {
								href: newLink.resourcePath?.value ?? "",
								resourcePath: newLink.resourcePath?.value ?? "",
							},
						},
					],
				};
			}

			if (node.content) {
				return {
					...node,
					content: await node.content.mapAsync(async (node) => await handleLinks(node)),
				};
			}

			return node;
		};

		return {
			comment: {
				...commentBlock.comment,
				content: await commentBlock.comment.content.mapAsync(async (node) => await handleLinks(node)),
			},
			answers: [
				...(await commentBlock.answers.mapAsync(async (answer) => ({
					...answer,
					content: await answer.content.mapAsync(async (node) => await handleLinks(node)),
				}))),
			],
		};
	}

	private _serialize<T>(articlePath: Path, work: () => Promise<T>): Promise<T> {
		const key = articlePath.value;
		const next = (this._writes.get(key) ?? Promise.resolve()).then(work, work);
		this._writes.set(
			key,
			next.catch(() => {}),
		);
		return next;
	}

	private _onCheckout() {
		this._comments.clear();
		this._assignedComments.clear();
	}

	private async _onFilesChanged(items: ItemRefStatus[], versions?: GitVersionRange) {
		// Gramax's own moves take the comments along in `_onItemMoved`; only git moves an article behind its back
		if (!versions) return;

		const left = await this._commentsLeftAtDeletedArticles(items);
		if (!left.length) return;

		// Git does not record moves, yet it carries an article's local edits, comment anchors among them, to
		// wherever it decides the article went — and a comment shows only where its anchor is.
		const added = await this._readAddedArticles(items);
		for (const from of left) {
			const to = await this._articleHoldingAnchors(from, added);
			if (to) await this._moveComments(from, to);
		}
	}

	private async _commentsLeftAtDeletedArticles(items: ItemRefStatus[]): Promise<Path[]> {
		const left: Path[] = [];
		for (const { ref, status } of items) {
			if (status !== FileStatus.delete || ref.path.extension !== "md") continue;
			const articlePath = this._catalog.getItemRefPath(ref.path);
			if (await this._fp.exists(this.getFilePath(articlePath))) left.push(articlePath);
		}
		return left;
	}

	private async _readAddedArticles(items: ItemRefStatus[]): Promise<ArticleText[]> {
		const added: ArticleText[] = [];
		for (const { ref, status } of items) {
			if (status !== FileStatus.new || ref.path.extension !== "md") continue;
			const path = this._catalog.getItemRefPath(ref.path);
			if (await this._fp.exists(path)) added.push({ path, text: await this._fp.read(path) });
		}
		return added;
	}

	private async _articleHoldingAnchors(from: Path, articles: ArticleText[]): Promise<Path | null> {
		const formatter = getFormatterType(this._catalog.props.syntax);
		const anchors = Object.keys(await this._read(from)).map((id) => formatter.openTag("comment", { id }));
		return articles.find(({ text }) => anchors.some((anchor) => text.includes(anchor)))?.path ?? null;
	}

	private async _onItemMoved(from: Path, to: Path) {
		if (from.compare(to)) return;

		await this._moveComments(from, to);

		this._rekey(this._comments, from.value, to.value);
		this._rekey(this._assignedComments, from.value, to.value);
	}

	private async _moveComments(from: Path, to: Path) {
		const oldFilePath = this.getFilePath(from);
		if (!(await this._fp.exists(oldFilePath))) return;

		const newFilePath = this.getFilePath(to);
		if (!(await this._fp.exists(newFilePath))) {
			await this._fp.move(oldFilePath, newFilePath);
			return;
		}

		await this._write(to, { ...(await this._read(from)), ...(await this._read(to)) });
		await this._fp.delete(oldFilePath);
	}

	private _rekey<T>(map: Map<string, T>, from: string, to: string) {
		if (!map.has(from)) return;
		map.set(to, map.get(from));
		map.delete(from);
	}
}

export default CommentProvider;
