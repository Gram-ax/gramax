import liftBlocksOutOfLines, { liftOut } from "@ext/markdown/core/edit/logic/Prosemirror/liftBlocksOutOfLines";
import type TokenTransformerFunc from "@ext/markdown/core/edit/logic/Prosemirror/TokenTransformerFunc";
import { inheritMap } from "@ext/markdown/core/Parser/Transformer/tokenMap";
import assignHeadingIds from "@ext/markdown/elements/heading/logic/assignHeadingIds";
import { isMarkdocTag, MARKDOC_NODES, markdocNodeType } from "@ext/markdown/elements/md/model/markdocNodes";
import type { JSONContent } from "@tiptap/core";
import type { Schema as ProsemirrorSchema } from "prosemirror-model";
import type PrivateParserContext from "../../../Parser/ParserContext/PrivateParserContext";
import { type Schema, SchemaType } from "../../../render/logic/Markdoc";
import type NodeTransformerFunc from "./NodeTransformerFunc";

// biome-ignore lint/suspicious/noExplicitAny: token type is not yet defined
type Token = any;

export class Transformer {
	private readonly _firstPassTransformers: TokenTransformerFunc[];
	private readonly _secondPassTransformers: TokenTransformerFunc[];

	constructor(
		private _schemes: Record<string, Schema>,
		private _nodeTransformerFuncs: NodeTransformerFunc[],
		tokenTransformerFuncs: TokenTransformerFunc[],
		private _context: PrivateParserContext,
		private _schema: ProsemirrorSchema,
	) {
		this._firstPassTransformers = [
			this._annotationTokenTransformer,
			this._variableTokenTransformer,
			this._tagTokenTransformer,
			...tokenTransformerFuncs,
		];
		this._secondPassTransformers = [
			this._openCloseTokenTransformer,
			...tokenTransformerFuncs,
			this._inlineTokenTransformer,
		];
	}

	async transformTree(
		node: JSONContent,
		previousNode?: JSONContent,
		nextNode?: JSONContent,
		count?: number,
	): Promise<JSONContent> {
		if (node?.content) {
			const newContent = [];
			for (let i = 0; i < node.content.length; i++) {
				const value = node.content[i];
				newContent.push(
					await this.transformTree(
						value,
						i === 0 ? null : node.content[i - 1],
						i === node.content.length - 1 ? null : node.content[i + 1],
						count + i + 1,
					),
				);
			}
			node.content = newContent.flat().filter((n) => n);
		}

		for (const nodeTransformerFunc of this._nodeTransformerFuncs) {
			const res = await nodeTransformerFunc(node, previousNode, nextNode, this._context, count);
			if (res?.isSet) return res.value;
		}

		return node;
	}

	transformToken(inputTokens: Token[]): Token[] {
		if (inputTokens.length === 0) {
			return [
				{ type: "paragraph_open", tag: "p" },
				{ type: "paragraph_close", tag: "p" },
			];
		}

		const generatedTokens = new WeakSet<object>();
		const firstPassTokens = this._transformTokens(inputTokens, this._firstPassTransformers, false, generatedTokens);
		const tokens = this._transformTokens(firstPassTokens, this._secondPassTransformers, true, generatedTokens);
		return assignHeadingIds(liftBlocksOutOfLines(tokens), this._context?.headingIds ?? new Set());
	}

	private _transformTokens(
		tokens: Token[],
		transformerFuncs: TokenTransformerFunc[],
		isSecondPass: boolean,
		generatedTokens: WeakSet<object>,
	): Token[] {
		const transformedTokens: Token[] = [];
		for (let index = 0; index < tokens.length; index++) {
			const transformed = this._transformToken(
				tokens,
				index,
				tokens[index],
				index === 0 ? null : tokens[index - 1],
				undefined,
				transformerFuncs,
				isSecondPass,
				generatedTokens,
			);
			this._appendTokenResult(transformedTokens, transformed);
		}
		return transformedTokens;
	}

	private _appendTokenResult(target: Token[], result: Token | Token[]): void {
		if (Array.isArray(result)) {
			for (const token of result) {
				if (token) target.push(token);
			}
		} else if (result) {
			target.push(result);
		}
	}

	private _variableTokenTransformer: TokenTransformerFunc = ({ token, transformer }) => {
		if (token.type === "variable") return transformer.getMarkdocNodeToken("variable", { name: token.info });
	};

	private _annotationTokenTransformer: TokenTransformerFunc = ({ token, transformer, parent }) => {
		if (token.type === "annotation") {
			if (parent?.type !== "inline")
				return transformer.getParagraphTokens([
					transformer.getMarkdocNodeToken("annotation", { info: token.info }),
				]);
			if (!parent.attrs) parent.attrs = {};
			if (token.meta?.attributes)
				token.meta?.attributes.forEach(({ name, value }) => {
					parent.attrs[name] = value;
				});
			parent.attrs.info = token.info;
			return null;
		}
	};

	private _openCloseTokenTransformer: TokenTransformerFunc = ({ token, previous }) => {
		if (token?.type?.includes("_close") && previous?.type?.includes("_open")) {
			const tokenTypeName = token.type.match(/(.*?)_close/)?.[1];
			if (
				tokenTypeName &&
				tokenTypeName !== "tableRow" &&
				// quizTokensTransformer drops column tokens by index; a padding paragraph would strand the close token.
				tokenTypeName !== "questionColumn" &&
				tokenTypeName !== "inlineHtmlTag" &&
				tokenTypeName === previous.type.match(/(.*?)_open/)?.[1]
			) {
				return [{ type: "paragraph_open", tag: "p" }, { type: "paragraph_close", tag: "p" }, token];
			}
		}
	};

	private _inlineTokenTransformer: TokenTransformerFunc = ({ token, transformer, previous }) => {
		if (token && token.type === "inline" && token.attrs) {
			if (previous.type !== "heading_open") {
				token.children.push(transformer.getMarkdocNodeToken("annotation", { info: token.attrs.info }));
			} else {
				if (!previous.attrs) previous.attrs = {};
				previous.attrs = { ...token.attrs, ...previous.attrs };
				// The space before `{#id}` separated it from the text; markdown-it trims the end of a heading only up to the id.
				const last = token.children.at(-1);
				if (last?.type === "text") last.content = last.content.trimEnd();
			}
		}
	};

	private static _tagAliases: Record<string, string> = {
		"snippet-link": "fragment-link",
		snippet: "fragment",
	};

	private _tagTokenTransformer: TokenTransformerFunc = ({ token, transformer, parent }) => {
		if (token.type === "tag" || token.type === "tag_open" || token.type === "tag_close") {
			const attrs: Record<string, unknown> = {};
			if (token.meta?.attributes)
				token.meta?.attributes.forEach(({ name, value }) => {
					attrs[name] = value;
				});
			const tagName = Transformer._tagAliases[token.meta.tag] ?? token.meta.tag;
			if (isMarkdocTag(tagName)) {
				if (token.type === "tag_close") return null;
				const isDisplayFormula =
					tagName === "formula" && (attrs.content as string)?.includes("$$") && parent?.type !== "inline";
				const nodeToken = transformer.getMarkdocNodeToken(markdocNodeType(tagName, isDisplayFormula), attrs);
				if (MARKDOC_NODES[nodeToken.type].block) return parent ? liftOut(nodeToken) : nodeToken;
				return parent ? nodeToken : transformer.getParagraphTokens([nodeToken]);
			}

			const newNode = {
				type: tagName,
				tag: tagName,
				attrs,
			};

			if (!this._schema.nodes?.[newNode.type] && !this._schema.marks?.[newNode.type]) {
				if (!transformer._schemes[tagName]) throw new Error(`Markdoc tag "${tagName}" has no editor node`);
				const part = token.type === "tag_open" ? "open" : token.type === "tag_close" ? "close" : "self";
				const nodeToken = transformer.getMarkdocNodeToken("markup", { tag: tagName, attributes: attrs, part });
				return parent ? nodeToken : transformer.getParagraphTokens([nodeToken]);
			}

			if (token.type === "tag_open") newNode.type = `${newNode.type}_open`;
			if (token.type === "tag_close") newNode.type = `${newNode.type}_close`;

			if (parent && transformer._schemes[tagName]?.type === SchemaType.block) return liftOut(newNode);

			return newNode;
		}
	};

	private _transformToken(
		tokens: Token[],
		id: number,
		inputToken: Token,
		previous?: Token,
		parent?: Token,
		transformerFuncs: TokenTransformerFunc[] = this._firstPassTransformers,
		isSecondPass = false,
		generatedTokens = new WeakSet<object>(),
	): Token | Token[] {
		let token = inputToken;
		for (const transformFunc of transformerFuncs) {
			if (
				isSecondPass &&
				this._isBuiltInSecondPassTransformer(transformFunc) &&
				!this._needsSecondPass(token, previous, generatedTokens)
			) {
				continue;
			}

			const result = transformFunc({ id, tokens, token, previous, parent, transformer: this });
			if (result !== undefined) {
				if (!isSecondPass) this._markGeneratedTokens(result, generatedTokens);
				// Whatever a transformer builds stands in for the token it was handed, so it inherits
				// the line that token came from. This is the one place every transformer's result
				// passes through, so the rule holds for the ones added later too.
				inheritMap(token, result);
				token = result;
				return token;
			}
		}

		if (token?.children) {
			const children = token.children;
			const transformedChildren: Token[] = [];
			for (let index = 0; index < children.length; index++) {
				const transformed = this._transformToken(
					children,
					index,
					children[index],
					index === 0 ? null : children[index - 1],
					token,
					transformerFuncs,
					isSecondPass,
					generatedTokens,
				);
				this._appendTokenResult(transformedChildren, transformed);
			}
			token.children = transformedChildren;
		}

		return token;
	}

	private _needsSecondPass(token: Token, previous: Token, generatedTokens: WeakSet<object>): boolean {
		if (token && typeof token === "object" && generatedTokens.has(token)) return true;
		if (token?.type === "inline" && token.attrs) return true;
		return Boolean(token?.type?.includes("_close") && previous?.type?.includes("_open"));
	}

	private _isBuiltInSecondPassTransformer(transformer: TokenTransformerFunc): boolean {
		return transformer === this._openCloseTokenTransformer || transformer === this._inlineTokenTransformer;
	}

	private _markGeneratedTokens(result: Token | Token[], generatedTokens: WeakSet<object>): void {
		if (Array.isArray(result)) {
			for (const token of result) this._markGeneratedTokens(token, generatedTokens);
			return;
		}
		if (!result || typeof result !== "object") return;
		generatedTokens.add(result);
		if (result.children) this._markGeneratedTokens(result.children, generatedTokens);
	}

	public getParagraphTokens(children: Token[]) {
		return [
			{ type: "paragraph_open", tag: "p" },
			{ type: "inline", tag: "", children, content: "" },
			{ type: "paragraph_close", tag: "p" },
		];
	}

	public getMarkdocNodeToken(type: string, attrs: Record<string, unknown>) {
		return { type, tag: type, attrs };
	}
}
