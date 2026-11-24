import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type { RenderableTreeNode } from "@ext/markdown/core/render/logic/Markdoc";
import { getHeaderTitle } from "@ext/markdown/elements/heading/render/model/heading";
import { isTag } from "@ext/pdfExport/utils/isTag";
import type { JSONContent } from "@tiptap/core";
import assert from "assert";
import type { ArticleAdapter, ArticleAdapterContext, CopiedFile } from "./adapters/adapter";
import { CommentAdapter } from "./adapters/commentAdapter";
import { LinkAdapter } from "./adapters/linkAdapter";
import { MermaidAdapter } from "./adapters/mermaidAdapter";
import { PropsAdapter } from "./adapters/propsAdapter";
import type { AgentFileHandler } from "./agentFileHandler";
import { type HeadingAnchor, MarkdownDocumentParser, type MarkdownHeading } from "./markdownParser";

export class AgentArticleParser {
	private static readonly _expandAdapters: ArticleAdapter[] = [
		new MermaidAdapter(),
		new CommentAdapter(),
		new PropsAdapter(),
		new LinkAdapter(),
	];

	private static readonly _applyAdapters: ArticleAdapter[] = [
		new CommentAdapter(),
		new PropsAdapter(),
		new LinkAdapter(),
		new MermaidAdapter(),
	];

	private static readonly _embeddedArticleTags = new Set(["Include", "Fragment"]);

	private readonly _deletedFiles: string[] = [];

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
		return AgentArticleParser._expandStorageToAgentView(this._storageBody, this._context);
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

	private async _getHeadingAnchors(): Promise<HeadingAnchor[]> {
		const { app, ctx, catalog, item } = this._context;
		const parserContext = await app.parserContextFactory.fromArticle(
			item,
			catalog,
			convertContentToUiLanguage(ctx.contentLanguage || catalog.props.language),
		);
		const { renderTree } = await app.parser.parse(this._storageBody, parserContext);
		return AgentArticleParser._collectHeadingAnchors(renderTree);
	}

	private static _collectHeadingAnchors(node: RenderableTreeNode | JSONContent): HeadingAnchor[] {
		if (!node || typeof node !== "object") return [];
		if (!isTag(node)) return (node.content ?? []).flatMap(AgentArticleParser._collectHeadingAnchors);
		if (AgentArticleParser._embeddedArticleTags.has(node.name)) return [];
		const own = node.name === "Heading" ? [{ id: node.attributes.id, title: getHeaderTitle(node.children) }] : [];
		return [...own, ...(node.children ?? []).flatMap(AgentArticleParser._collectHeadingAnchors)];
	}

	async applyChanges(agentMarkdown: string): Promise<string> {
		this._assertNoHtmlEntitiesInAgentMarkdown(agentMarkdown);
		return AgentArticleParser._applyAgentViewToStorage(agentMarkdown, this._context);
	}

	private _assertNoHtmlEntitiesInAgentMarkdown(agentMarkdown: string): void {
		if (!/[<>]/.test(this._storageBody)) return;
		assert(
			!agentMarkdown.includes("&lt;") && !agentMarkdown.includes("&gt;") && !agentMarkdown.includes("&amp;"),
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
