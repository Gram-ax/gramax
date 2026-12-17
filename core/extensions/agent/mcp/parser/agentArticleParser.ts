import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import generateUniqueID from "@core/utils/generateUniqueID";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import { isTextNode, readChildren } from "@ext/markdown/core/render/logic/readContent";
import type { JSONContent } from "@tiptap/core";
import assert from "assert";
import { getAgentMode } from "../../core/agentMode";
import type { ArticleAdapter, ArticleAdapterContext, CopiedFile } from "./adapters/adapter";
import { CommentAdapter } from "./adapters/commentAdapter";
import { DrawioAdapter } from "./adapters/drawioAdapter";
import { LinkAdapter } from "./adapters/linkAdapter";
import { MermaidAdapter } from "./adapters/mermaidAdapter";
import { PropsAdapter } from "./adapters/propsAdapter";
import type { AgentFileHandler } from "./agentFileHandler";
import {
	AgentFragments,
	FRAGMENT_STORAGE_TAG_RE,
	type FragmentEdit,
	type FragmentTag,
	type FragmentView,
} from "./agentFragments";
import { FRAGMENT_BLOCK_RE, type HeadingAnchor, MarkdownDocumentParser, type MarkdownHeading } from "./markdownParser";

type ArticleFragments = Map<string, { view: FragmentView; storageTags: string[] }>;

export class AgentArticleParser {
	private static readonly _expandAdapters: ArticleAdapter[] = [
		new MermaidAdapter(),
		new DrawioAdapter(),
		new CommentAdapter(),
		new PropsAdapter(),
		new LinkAdapter(),
	];

	private static readonly _applyAdapters: ArticleAdapter[] = [
		new CommentAdapter(),
		new PropsAdapter(),
		new LinkAdapter(),
		new MermaidAdapter(),
		new DrawioAdapter(),
	];

	private static readonly _embeddedArticleTypes = new Set(["include", "fragment"]);

	private readonly _deletedFiles: string[] = [];
	private _fragments?: Promise<ArticleFragments>;
	private _fragmentEdits: FragmentEdit[] = [];

	private constructor(
		private readonly _storageBody: string,
		private readonly _context: ArticleAdapterContext,
	) {}

	static async open(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		catalog: ContextualCatalog,
		item: Article | Category,
		sessionId?: string,
	): Promise<AgentArticleParser> {
		const context: ArticleAdapterContext = {
			app,
			ctx,
			commands,
			catalog,
			item,
			sessionId,
			fileHandles: app.agentManager.sessions.fileHandles(sessionId),
			copiedFiles: [],
			unreferencedFiles: [],
			propsChanged: false,
			embeddingChain: [item.ref.path.value],
		};
		const storageBody = await item.getContent();
		return new AgentArticleParser(storageBody, context);
	}

	get storageBody(): string {
		return this._storageBody;
	}

	get copiedFiles(): CopiedFile[] {
		return this._context.copiedFiles;
	}

	get fileHandles(): AgentFileHandler | undefined {
		return this._context.fileHandles;
	}

	get deletedFiles(): string[] {
		return this._deletedFiles;
	}

	get propsChanged(): boolean {
		return this._context.propsChanged;
	}

	get fragmentEdits(): FragmentEdit[] {
		return this._fragmentEdits;
	}

	get catalog(): ContextualCatalog {
		return this._context.catalog;
	}

	async openEmbedded(catalog: ContextualCatalog, item: Article): Promise<AgentArticleParser> {
		const { app, ctx, commands, sessionId, embeddingChain } = this._context;
		const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item, sessionId);
		parser._context.embeddingChain = [...embeddingChain, item.ref.path.value];
		return parser;
	}

	async removeUnreferencedFiles(): Promise<void> {
		const { commands, ctx, catalog, item, unreferencedFiles } = this._context;
		if (!unreferencedFiles.length) return;
		const skill = await catalog.customProviders.agentResourcesProvider.getSkillArticleByPath(item.ref.path);
		const owner = skill
			? { articlePath: skill.ref.path.name, providerType: "agentSkill" }
			: { articlePath: item.ref.path.value };
		const removeCmd = commands.article.resource.removeResource;
		for (const file of unreferencedFiles) {
			await removeCmd.do(
				removeCmd.params(ctx, { src: file.storageHref, catalogName: catalog.name, ...owner }, undefined),
			);
			this._deletedFiles.push(file.agentHref);
		}
	}

	async getMarkdownForAgent(): Promise<string> {
		const markdown = await AgentArticleParser._expandStorageToAgentView(this._storageBody, this._context);
		if (!AgentFragments.hasStorageTags(markdown)) return markdown;
		const fragments = await this._readFragments();
		return AgentFragments.replaceOutsideCode(markdown, FRAGMENT_STORAGE_TAG_RE, async (match) => {
			const fragment = fragments.get(AgentFragments.key(AgentFragments.fromStorageTag(match)));
			if (!fragment) return match[0];
			if (getAgentMode() === "readOnly") return AgentFragments.formatForReader(fragment.view, this._isEmbedded());
			return AgentFragments.formatBlock(fragment.view);
		});
	}

	async getBodyForAgent(): Promise<string> {
		return PropsAdapter.splitFrontmatter(await this.getMarkdownForAgent()).body;
	}

	async withFrontmatter(body: string): Promise<string> {
		return PropsAdapter.splitFrontmatter(await this.getMarkdownForAgent()).frontmatter + body;
	}

	async getHeadingHierarchy(): Promise<MarkdownHeading[]> {
		return MarkdownDocumentParser.getHeadingHierarchy(
			await this.getMarkdownForAgent(),
			true,
			await this._getHeadingAnchors(),
		);
	}

	async getMarkdownForHeading(headingId: string): Promise<string> {
		return MarkdownDocumentParser.getHeadingSectionMarkdown(
			await this.getMarkdownForAgent(),
			headingId,
			true,
			await this._getHeadingAnchors(),
		);
	}

	async applyHeadingSectionEdit(headingId: string, content: string): Promise<string> {
		return MarkdownDocumentParser.applyHeadingSectionEdit(
			await this.getMarkdownForAgent(),
			headingId,
			content,
			await this._getHeadingAnchors(),
		);
	}

	async applyHeadingSectionEditWithRange(
		headingId: string,
		content: string,
	): Promise<{ markdown: string; range: { start: number; end: number } }> {
		return MarkdownDocumentParser.applyHeadingSectionEditWithRange(
			await this.getMarkdownForAgent(),
			headingId,
			content,
			await this._getHeadingAnchors(),
		);
	}

	private async _getHeadingAnchors(): Promise<HeadingAnchor[]> {
		const { app, ctx, catalog, item } = this._context;
		const parserContext = await app.parserContextFactory.fromArticle(
			item,
			catalog,
			convertContentToUiLanguage(ctx.contentLanguage || catalog.props.language),
		);
		const { tree } = await app.parser.parse(this._storageBody, parserContext);
		return AgentArticleParser._collectHeadingAnchors(tree);
	}

	private static _collectHeadingAnchors(node: JSONContent): HeadingAnchor[] {
		if (!node || isTextNode(node) || AgentArticleParser._embeddedArticleTypes.has(node.type)) return [];
		const own = node.type === "heading" ? [{ id: node.attrs.id, title: AgentArticleParser._textOf(node) }] : [];
		return [...own, ...readChildren(node).flatMap(AgentArticleParser._collectHeadingAnchors)];
	}

	private static _textOf(node: JSONContent): string {
		return isTextNode(node) ? node.text : readChildren(node).map(AgentArticleParser._textOf).join("");
	}

	async applyChanges(
		agentMarkdown: string,
		authoredMarkdown = agentMarkdown,
		copyWrite?: ArticleAdapterContext["copyWrite"],
	): Promise<string> {
		this._assertNoHtmlEntitiesInAgentMarkdown(authoredMarkdown);
		const markdown = await this._collapseFragments(agentMarkdown);
		this._context.copyWrite = copyWrite;
		return AgentArticleParser._applyAgentViewToStorage(markdown, this._context);
	}

	private _readFragments(): Promise<ArticleFragments> {
		this._fragments ??= this._readStorageFragments();
		return this._fragments;
	}

	private async _readStorageFragments(): Promise<ArticleFragments> {
		const fragments: ArticleFragments = new Map();
		if (!AgentFragments.hasStorageTags(this._storageBody)) return fragments;
		for (const match of AgentFragments.matchOutsideCode(this._storageBody, FRAGMENT_STORAGE_TAG_RE)) {
			const tag = AgentFragments.fromStorageTag(match);
			const key = AgentFragments.key(tag);
			const known = fragments.get(key);
			if (known) known.storageTags.push(match[0]);
			else fragments.set(key, { view: await this._readFragment(tag), storageTags: [match[0]] });
		}
		return fragments;
	}

	private async _readFragment(tag: FragmentTag): Promise<FragmentView> {
		const { ctx, catalog, embeddingChain } = this._context;
		const found = await AgentFragments.view(catalog, tag, embeddingChain);
		if (!("resolved" in found)) return found;
		const owner = AgentFragments.ownerOf(ctx, catalog, found.resolved);
		const address = await AgentFragments.addressOf(owner, found.resolved);
		if (this._isEmbedded() && getAgentMode() !== "readOnly") return { ...found, address };
		const parser = await this.openEmbedded(owner, found.resolved.article);
		const body = (await parser.getBodyForAgent()).trim();
		return { ...found, address, body };
	}

	private _isEmbedded(): boolean {
		return this._context.embeddingChain.length > 1;
	}

	private async _collapseFragments(agentMarkdown: string): Promise<string> {
		const fragments = await this._readFragments();
		const placed = new Map<string, number>();
		const edits = new Map<string, FragmentEdit>();
		const collapsed = await AgentFragments.replaceOutsideCode(agentMarkdown, FRAGMENT_BLOCK_RE, async (match) => {
			const attrs = MarkdownDocumentParser.parseXmlAttrs(match[1] ?? "");
			const body = match[2]?.trim();
			const tag = AgentFragments.fromAttrs(attrs);
			if (!tag.id) return this._newFragment(edits, attrs.title, body);

			const key = AgentFragments.key(tag);
			let fragment = fragments.get(key);
			if (!fragment) {
				fragment = { view: await this._readFragment(tag), storageTags: [] };
				fragments.set(key, fragment);
			}
			const index = placed.get(key) ?? 0;
			placed.set(key, index + 1);
			const storageTag = fragment.storageTags[index] ?? AgentFragments.formatStorageTag(tag);

			const { view } = fragment;
			if (body === undefined || ("body" in view && view.body === body)) return storageTag;
			assert("resolved" in view, `Fragment "${tag.id}" cannot be edited: ${"error" in view ? view.error : ""}`);
			const edited = edits.get(key);
			assert(
				!edited || edited.body === body,
				`Fragment "${tag.id}" appears more than once with different text: edit one of its blocks only`,
			);
			edits.set(key, { tag, body, resolved: view.resolved });
			return storageTag;
		});
		this._fragmentEdits = Array.from(edits.values());
		return collapsed;
	}

	private _newFragment(edits: Map<string, FragmentEdit>, title: string | undefined, body: string | undefined) {
		assert(title?.trim(), "A new fragment block needs a title attribute");
		assert(body, "A new fragment block needs its text between <fragment> and </fragment>");
		const tag = { id: generateUniqueID() };
		edits.set(AgentFragments.key(tag), { tag, body, title: title.trim() });
		return AgentFragments.formatStorageTag(tag);
	}

	private _assertNoHtmlEntitiesInAgentMarkdown(agentMarkdown: string): void {
		if (!/[<>]/.test(this._storageBody)) return;
		assert(
			["&lt;", "&gt;", "&amp;"].every(
				(entity) => agentMarkdown.split(entity).length <= this._storageBody.split(entity).length,
			),
			"content must not use HTML entities (&lt;, &gt;, &amp;) when the article uses literal angle brackets",
		);
	}

	private static async _expandStorageToAgentView(
		storageMarkdown: string,
		context: ArticleAdapterContext,
	): Promise<string> {
		let markdown = storageMarkdown;
		for (const adapter of AgentArticleParser._expandAdapters) {
			markdown = await adapter.expandToAgentView(markdown, context);
		}
		return markdown;
	}

	private static async _applyAgentViewToStorage(
		agentMarkdown: string,
		context: ArticleAdapterContext,
	): Promise<string> {
		let markdown = agentMarkdown;
		for (const adapter of AgentArticleParser._applyAdapters) {
			markdown = await adapter.applyAgentViewToStorage(markdown, context);
		}
		return markdown;
	}
}
