import { createEventEmitter } from "@core/Event/EventEmitter";
import type { Content } from "@core/FileStructue/Article/Article";
import { isDebugLoggingEnabled } from "@ext/loggers/isDebugLoggingEnabled";
import type NodeTransformerFunc from "@ext/markdown/core/edit/logic/Prosemirror/NodeTransformerFunc";
import type TokenTransformerFunc from "@ext/markdown/core/edit/logic/Prosemirror/TokenTransformerFunc";
import editTreeToRenderTree from "@ext/markdown/core/Parser/EditTreeToRenderTree";
import ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import { asNested, positionOf } from "@ext/markdown/core/Parser/Error/ParsePosition";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import type ParserEvents from "@ext/markdown/core/Parser/ParserEvents";
import quizTokensTransformer from "@ext/markdown/elements/answer/edit/logic/quizTokensTransformer";
import inlineNodeTransformers from "@ext/markdown/elements/comment/edit/logic/inlineNodeTransformers";
import commentTokenTransformer from "@ext/markdown/elements/comment/logic/commentTokenTransformer";
import cutTokenTransformer from "@ext/markdown/elements/cut/logic/cutTokenTransformer";
import inlineCutNodeTransformer from "@ext/markdown/elements/cut/logic/inlineCutNodeTransformer";
import diagramsNodeTransformer from "@ext/markdown/elements/diagrams/logic/transformer/diagramsNodeTransformer";
import fileMarkTransformer from "@ext/markdown/elements/file/logic/fileMarkTransformer";
import galleryFenceTokenTransformer from "@ext/markdown/elements/gallery/edit/logic/galleryFenceTokenTransformer";
import htmlTokenTransformer from "@ext/markdown/elements/html/logic/htmlTokenTransformer";
import htmlTagNodeTransformer from "@ext/markdown/elements/htmlTag/logic/htmlTagNodeTransformer";
import htmlTagTokenTransformer from "@ext/markdown/elements/htmlTag/logic/htmlTagTokenTransformer";
import iconTokenTransformer from "@ext/markdown/elements/icon/logic/iconTokenTransformer";
import imageTokenTransformer from "@ext/markdown/elements/image/logic/imageTokenTransformer";
import inlineImageTokenTransformer from "@ext/markdown/elements/inlineImage/edit/logic/inlineImageTokenTransformer";
import inlinePropertyTokenTransformer from "@ext/markdown/elements/inlineProperty/edit/logic/inlinePropertyTokenTransformer";
import taskListNodeTransformer from "@ext/markdown/elements/list/edit/models/taskList/logic/taskListNodeTransformer";
import blockMdNodeTransformer from "@ext/markdown/elements/md/logic/blockMdNodeTransformer";
import noteNodeTransformer from "@ext/markdown/elements/note/logic/noteNodeTransformer";
import paragraphNodeTransformer from "@ext/markdown/elements/paragraph/logic/paragraphNodeTransformer";
import sourceCommentTokenTransformer from "@ext/markdown/elements/sourceComment/edit/logic/sourceCommentTokenTransformer";
import tableNodeTransform from "@ext/markdown/elements/table/logic/tableNodeTransform";
import tableTokenTransformer from "@ext/markdown/elements/table/logic/tableTokenTransformer";
import unsupportedNodeTransformer from "@ext/markdown/elements/unsupported/logic/unsupportedNodeTransformer";
import { getPluginParseSignature } from "@plugins/store";
import type { JSONContent } from "@tiptap/core";
import type { Node, Schema as ProsemirrorSchema } from "prosemirror-model";
import { ProsemirrorMarkdownParser, ProsemirrorTransformer } from "../edit/logic/Prosemirror";
import { getSchema } from "../edit/logic/Prosemirror/schema";
import { getTokens } from "../edit/logic/Prosemirror/tokens";
import getComponentsHTML from "../render/components/getComponents/getComponentsHTML";
import getNodeElementRenderModels from "../render/logic/getRenderElements/getNodeElementRenderModels";
import getTagElementRenderModels from "../render/logic/getRenderElements/getTagElementRenderModels";
import {
	type Config,
	parse,
	type RenderableTreeNode,
	type RenderableTreeNodes,
	renderers,
	type Schema,
	type Token,
	Tokenizer,
	transform,
} from "../render/logic/Markdoc";
import { tokenizerEnv } from "../render/logic/Markdoc/src/tokenizer/sourceBeforeRewrite";
import MdParser from "./MdParser/MdParser";
import type ParserContext from "./ParserContext/ParserContext";
import { createParseScheduler, type ParseSchedule } from "./ParseScheduler";
import preTransformTokens from "./Transformer/preTransformTokens";

const katexPlugin = import("@traptitech/markdown-it-katex");
let resolvedKatexPlugin: Awaited<typeof katexPlugin>["default"] = null;
const katexPluginReady = katexPlugin.then((m) => {
	resolvedKatexPlugin = m.default;
});

export type EditRenderableTreeNode = RenderableTreeNode | Node;

/**
 * The failure the article's reader is shown. A `ParseError` from a nested parse is rebuilt rather
 * than wrapped or passed on: wrapping buries the parser's words, passing on would offer another
 * text's line as this article's.
 */
export const asParseError = (e: unknown, content: string, trustworthy: boolean) =>
	e instanceof ParseError
		? new ParseError((e.cause as Error) ?? e, content, asNested(e.props?.position))
		: new ParseError(e as Error, content, positionOf(e, trustworthy));

export default class MarkdownParser {
	private _events = createEventEmitter<ParserEvents>();
	private _schema: ProsemirrorSchema;
	private _schemaPluginSignature: string;
	private _tokenizer: Tokenizer;
	private _tokenizerSignature: string;
	private readonly _parseScheduler = createParseScheduler();

	get events() {
		return this._events;
	}

	public async parse(content: string, context?: ParserContext, requestUrl?: string): Promise<Content> {
		const scheduler = this._parseScheduler.start();
		let trustworthy = false;
		try {
			const privateContext: PrivateParserContext = context ? createPrivateParserContext(context) : undefined;
			const schema = this._getSchema();

			await this._events.emit("before-parse", { mutable: { content }, context: privateContext, requestUrl });

			const schemes = this._getSchemes(privateContext);
			const { tokens, linesPreserved } = await this._getTokens(content, scheduler, schemes, privateContext);
			trustworthy = linesPreserved;
			const editTree = await this._editParser(tokens, schemes, privateContext, schema, scheduler);
			const renderTree = editTreeToRenderTree(editTree, schema);
			const renderTreeYield = scheduler();
			if (renderTreeYield) await renderTreeYield;

			const newContent: Content = {
				editTree,
				renderTree,
				parsedContext: privateContext,
				dependencies: privateContext ? privateContext.dependencies() : { list: [], complete: true },
			};

			await this._events.emit("after-parse", {
				mutable: { content: newContent },
				context: privateContext,
				requestUrl,
			});

			return newContent;
		} catch (e) {
			throw asParseError(e, content, trustworthy);
		} finally {
			this._parseScheduler.finish();
		}
	}

	public async editParse(content: string, context?: PrivateParserContext): Promise<JSONContent> {
		const scheduler = this._parseScheduler.start();
		let trustworthy = false;
		try {
			const schemes = this._getSchemes(context);
			const { tokens, linesPreserved } = await this._getTokens(content, scheduler, schemes, context);
			trustworthy = linesPreserved;
			return await this._editParser(tokens, schemes, context, this._getSchema(), scheduler);
		} catch (e) {
			throw asParseError(e, content, trustworthy);
		} finally {
			this._parseScheduler.finish();
		}
	}

	public async parseRenderableTreeNode(
		content: string,
		context?: PrivateParserContext,
		parserOptions?: ParserOptions,
	): Promise<RenderableTreeNodes> {
		const scheduler = this._parseScheduler.start();
		try {
			return await this._parseRenderableTreeNode(content, scheduler, context, parserOptions);
		} finally {
			this._parseScheduler.finish();
		}
	}

	private async _parseRenderableTreeNode(
		content: string,
		scheduler: ParseSchedule,
		context?: PrivateParserContext,
		parserOptions?: ParserOptions,
	): Promise<RenderableTreeNodes> {
		let trustworthy = false;
		try {
			const schemes = this._getSchemes(context);
			const { tokens, linesPreserved } = await this._getTokens(content, scheduler, schemes, context);
			trustworthy = linesPreserved;
			const renderTreeNode = await this._getRenderableTreeNode(tokens, schemes, context);
			return parserOptions ? this._oneElementTransformer(renderTreeNode, parserOptions) : renderTreeNode;
		} catch (e) {
			throw asParseError(e, content, trustworthy);
		}
	}

	public getHtml(renderTree: RenderableTreeNodes, context?: ParserContext, requestUrl?: string): string {
		return renderers.html(renderTree, {
			components: getComponentsHTML(requestUrl, context),
		});
	}

	private _getSchema(): ProsemirrorSchema {
		const pluginSignature = getPluginParseSignature();
		if (!this._schema || this._schemaPluginSignature !== pluginSignature) {
			this._schema = getSchema();
			this._schemaPluginSignature = pluginSignature;
		}
		return this._schema;
	}

	public async getRenderMarkdownIt(content: string): Promise<string> {
		await katexPluginReady;
		const tokenizer = new Tokenizer({ linkify: false });
		tokenizer.use(resolvedKatexPlugin, {
			blockClass: "math-block",
			errorColor: " #cc0000",
			strict: isDebugLoggingEnabled() ? "warn" : "ignore",
		});
		return tokenizer.renderToHtml(content);
	}

	private _oneElementTransformer(node: RenderableTreeNodes, parserOptions: ParserOptions): RenderableTreeNodes {
		const filter = (node: RenderableTreeNodes, name: string) => {
			if (Array.isArray(node)) return node.map((n) => filter(n, name));
			if (typeof node === "string") return node;
			if (node.name === name) return node.children;
			return node;
		};
		if (!parserOptions.isOneElement) return node;
		let result = filter(node, "article");
		if (parserOptions.isBlock) return result;
		result = filter(result, "p");
		return result;
	}

	private _getSchemes(context?: PrivateParserContext): Schemes {
		const tags = getTagElementRenderModels(context);
		const nodes = getNodeElementRenderModels(context);
		return { tags, nodes };
	}

	/** Tokens, plus whether the line numbering they carry still matches `content` after `preParse`. */
	private async _getTokens(
		content: string,
		scheduler: ParseSchedule,
		schemes?: Schemes,
		context?: PrivateParserContext,
	): Promise<{ tokens: Token[]; linesPreserved: boolean }> {
		const mdParser = new MdParser({ tags: schemes.tags });
		const parseDoc = mdParser.preParse(content);
		const linesPreserved = mdParser.linesPreserved;
		const preParseYield = scheduler();
		if (preParseYield) await preParseYield;
		const tokens = this._getTokenizer(schemes.tags).tokenize(
			parseDoc,
			tokenizerEnv(linesPreserved ? { original: content, rewritten: parseDoc } : undefined),
		);
		const tokenizeYield = scheduler();
		if (tokenizeYield) await tokenizeYield;
		return { tokens: await preTransformTokens({ tokens, context, parser: this, scheduler }), linesPreserved };
	}

	private _getTokenizer(tags?: Schemes["tags"]) {
		const pluginSignature = getPluginParseSignature();
		const tokenizerSignature = JSON.stringify([pluginSignature, Object.keys(tags ?? {}).sort()]);
		if (!this._tokenizer || this._tokenizerSignature !== tokenizerSignature) {
			this._tokenizer = new Tokenizer({ linkify: false }, this._getTokenizerTags(tags));
			this._tokenizerSignature = tokenizerSignature;
		}
		return this._tokenizer;
	}

	private _getTokenizerTags(tags?: Schemes["tags"]): Schemes["tags"] {
		if (!tags) return undefined;
		return Object.fromEntries(
			Object.entries(tags).map(([name, tag]) => [
				name,
				{ render: tag.render, selfClosing: tag.selfClosing, attributes: tag.attributes },
			]),
		);
	}
	private async _getRenderableTreeNode(
		tokens: Token[],
		schemes: Schemes,
		context?: PrivateParserContext,
	): Promise<RenderableTreeNode> {
		const variables = context?.getProp("variables") ?? {};
		const config: Config = { nodes: schemes.nodes, tags: schemes.tags, variables };
		const ast = parse(tokens);
		return transform(ast, config);
	}

	private async _editParser(
		tokens: Token[],
		schemes: Schemes,
		context: PrivateParserContext,
		schema: ProsemirrorSchema,
		scheduler: ParseSchedule,
	): Promise<JSONContent> {
		const prosemirrorParser = new ProsemirrorMarkdownParser(schema, undefined, getTokens(context));

		const nodeTransformers: NodeTransformerFunc[] = [
			fileMarkTransformer,
			htmlTagNodeTransformer,
			paragraphNodeTransformer,
			blockMdNodeTransformer,
			taskListNodeTransformer,
			inlineCutNodeTransformer,
			diagramsNodeTransformer,
			noteNodeTransformer,
			unsupportedNodeTransformer,
			inlineNodeTransformers,
			tableNodeTransform,
		];

		const tokenTransformers: TokenTransformerFunc[] = [
			inlineImageTokenTransformer,
			inlinePropertyTokenTransformer,
			htmlTokenTransformer,
			tableTokenTransformer,
			cutTokenTransformer,
			imageTokenTransformer,
			galleryFenceTokenTransformer,
			commentTokenTransformer,
			iconTokenTransformer,
			htmlTagTokenTransformer,
			quizTokensTransformer,
			sourceCommentTokenTransformer,
		];

		await this._events.emit("get-edit-transformers", {
			mutable: { nodeTransformers, tokenTransformers },
			context,
		});

		const transformer = new ProsemirrorTransformer(
			{ ...schemes.tags, ...schemes.nodes },
			nodeTransformers,
			tokenTransformers,
			context,
			schema,
		);

		const transformTokens = transformer.transformToken(tokens);
		const tokenTransformYield = scheduler();
		if (tokenTransformYield) await tokenTransformYield;

		const editTree = (await prosemirrorParser.parse(transformTokens)).toJSON();
		const editTreeYield = scheduler();
		if (editTreeYield) await editTreeYield;

		const transformEditTree = await transformer.transformTree(editTree, null, null, 0);
		const treeTransformYield = scheduler();
		if (treeTransformYield) await treeTransformYield;

		// An embedded block counts lines from its own first line, so the position is marked `nested`.
		const finalEditTree = await transformer.transformMdComponents(
			transformEditTree,
			async (content, context, options) => {
				try {
					return await this._parseRenderableTreeNode(content, scheduler, context, options);
				} catch (e) {
					if (!(e instanceof ParseError)) throw e;
					throw new ParseError(e.cause as Error, content, asNested(e.props?.position));
				}
			},
		);

		return finalEditTree;
	}
}

export function visit(tree: RenderableTreeNode, name: string, callback: (node: RenderableTreeNode) => void) {
	if (typeof tree !== "string") {
		if (tree.name === name) callback(tree);
		tree.children.forEach((children) => visit(children, name, callback));
	}
}

export interface ParserOptions {
	isOneElement?: boolean;
	isBlock?: boolean;
}

export interface Schemes {
	tags: Record<string, Schema>;
	nodes: Record<string, Schema>;
}
