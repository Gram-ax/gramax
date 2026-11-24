/** biome-ignore-all lint/suspicious/noExplicitAny: expected */
/** biome-ignore-all lint/suspicious/noAssignInExpressions: expected */
import { type Attrs, Mark, type MarkType, type Node, type NodeType, type Schema } from "prosemirror-model";

// import markdownit from "markdown-it";
// import { schema } from "./schema";
// import { tokens } from "./tokens";

// FIXME
type Token = any;
type MarkdownIt = any;
type Handler = (
	stat: MarkdownParseState,
	token: Token,
	tokens: Token[],
	i: number,
) => Promise<void> | void | Promise<any> | any;

function maybeMerge(a: Node, b: Node): Node | undefined {
	if (a.isText && b.isText && Mark.sameSet(a.marks, b.marks)) return (a as any).withText(a.text + b.text);
}

/** A failure that knows which line the parser was on, or `null` when no token carried one. */
/** What the schema refused: building `node`, it expected one of `expected` and got `got`. */
export type ContentMismatch = {
	node: string;
	/** 0-based line the construct was opened on — often where the real mistake is. */
	nodeLine: number | null;
	got: string;
	expected: string[];
};

export class MarkdownParseError extends Error {
	constructor(
		cause: Error,
		/** 0-based line of the text handed to the parser, or `null` when no token carried one. */
		readonly line: number | null,
		/** Present when the failure was a node whose content the schema does not allow. */
		readonly mismatch?: ContentMismatch,
	) {
		super(cause.message, { cause });
		this.name = "MarkdownParseError";
		// The API sends one level of cause, and this wrapper is raised far from where a token handler broke.
		if (cause.stack) this.stack = cause.stack;
	}
}

/** A node being built. `childLines` is index-aligned with `content`: everything appends via `push`. */
type StackFrame = {
	type: NodeType;
	attrs: Attrs | null;
	content: Node[];
	marks: readonly Mark[];
	line: number | null;
	childLines: (number | null)[];
};

/** Why a node cannot be built, asked of the schema: the first child its content expression refuses. */
function offendingChild(frame: StackFrame): { line: number | null; mismatch?: ContentMismatch } {
	let match = frame.type.contentMatch;
	for (let i = 0; i < frame.content.length; i++) {
		const next = match.matchType(frame.content[i].type);
		if (!next)
			return {
				line: frame.childLines[i] ?? frame.line,
				mismatch: {
					node: frame.type.name,
					nodeLine: frame.line,
					got: frame.content[i].type.name,
					expected: Array.from({ length: match.edgeCount }, (_, edge) => match.edge(edge).type.name),
				},
			};
		match = next;
	}
	return { line: frame.line };
}

// Object used to track the context of a running parse.
class MarkdownParseState {
	stack: StackFrame[];

	/** Line of the last token that carried one — what a failure falls back to. */
	line: number | null = null;

	/** Set while closing a node the schema refuses, so the failure can say what did not fit. */
	mismatch: ContentMismatch | undefined;

	constructor(
		readonly schema: Schema,
		readonly tokenHandlers: { [token: string]: Handler },
	) {
		this.stack = [this._frame(schema.topNodeType, null)];
	}

	top() {
		return this.stack[this.stack.length - 1];
	}

	/** The document itself is never closed by a token. */
	isOpen(type: NodeType) {
		return this.stack.some((frame, depth) => depth > 0 && frame.type === type);
	}

	push(elt: Node) {
		if (!this.stack.length) return;
		const top = this.top();
		top.content.push(elt);
		top.childLines.push(this.line);
	}

	private _frame(type: NodeType, attrs: Attrs | null): StackFrame {
		return { type, attrs, content: [], marks: Mark.none, line: this.line, childLines: [] };
	}

	// Adds the given text to the current position in the document,
	// using the current marks as styling.
	addText(text: string) {
		if (!text) return;
		const top = this.top(),
			nodes = top.content,
			last = nodes[nodes.length - 1];
		const node = this.schema.text(text, top.marks);
		let merged: Node;
		// A merge replaces the last child in place; anything genuinely new goes through `push`.
		if (last && (merged = maybeMerge(last, node))) nodes[nodes.length - 1] = merged;
		else this.push(node);
	}

	// Adds the given mark to the set of active marks.
	openMark(mark: Mark) {
		const top = this.top();
		top.marks = mark.addToSet(top.marks);
	}

	// Removes the given mark from the set of active marks.
	closeMark(mark: MarkType) {
		const top = this.top();
		top.marks = mark.removeFromSet(top.marks);
	}

	async parseTokens(toks: Token[]) {
		for (let i = 0; i < toks.length; i++) {
			const tok = toks[i];
			if (tok.map) this.line = tok.map[0];
			const handler: Handler = this.tokenHandlers[tok.type];
			if (!handler) throw new Error(`Token type \`${tok.type}\` not supported by Markdown parser`);
			const result = handler(this, tok, toks, i);
			if (result) await result;
		}
	}

	// Add a node at the current position.
	addNode(type: NodeType, attrs: Attrs | null, content?: readonly Node[]) {
		const top = this.top();
		const node = type.createAndFill(attrs, content, top ? top.marks : []);

		if (!node) throw new Error(`Failed to create node ${type.name}`);
		this.push(node);
		return node;
	}

	// Wrap subsequent content in a node of the given type.
	openNode(type: NodeType, attrs: Attrs | null) {
		this.stack.push(this._frame(type, attrs));
	}

	// Close and return the node that is currently on top of the stack.
	closeNode() {
		const info = this.stack.pop();
		try {
			return this.addNode(info.type, info.attrs, info.content);
		} catch (e) {
			// Content is matched a second time only for the node the schema refused, not on every close.
			({ line: this.line, mismatch: this.mismatch } = offendingChild(info));
			throw e;
		}
	}
}

async function attrs(spec: ParseSpec, token: Token, tokens: Token[], i: number) {
	if (spec.getAttrs) return { ...(await spec.getAttrs(token, tokens, i)) };
	// For backwards compatibility when `attrs` is a Function
	if (spec.attrs instanceof Function) return { ...spec.attrs(token) };
	return { ...spec.attrs };
}

// Code content is represented as a single token with a `content`
// property in Markdown-it.
const nodesWithoutCloseToken = ["code_inline", "code_block", "fence", "taskItem"];
function noCloseToken(spec: ParseSpec, type: string) {
	return spec.noCloseToken || nodesWithoutCloseToken.includes(type);
}

function withoutTrailingNewline(str: string) {
	return str[str.length - 1] === "\n" ? str.slice(0, str.length - 1) : str;
}

function noOp() {
	//
}

function tokenHandlers(schema: Schema, tokens: { [token: string]: ParseSpec }) {
	const handlers: { [token: string]: Handler } = Object.create(null);

	for (const type in tokens) {
		const spec = tokens[type];
		const hasDynamicAttrs = !!spec.getAttrs || spec.attrs instanceof Function;
		if (spec.block) {
			const nodeType = (schema as any).nodeType(spec.block);
			if (noCloseToken(spec, type)) {
				handlers[type] = hasDynamicAttrs
					? async (state, tok, tokens, i) => {
							state.openNode(nodeType, await attrs(spec, tok, tokens, i));
							state.addText(withoutTrailingNewline(tok.content));
							state.closeNode();
						}
					: (state, tok) => {
							state.openNode(nodeType, { ...spec.attrs });
							state.addText(withoutTrailingNewline(tok.content));
							state.closeNode();
						};
			} else {
				handlers[`${type}_open`] = hasDynamicAttrs
					? async (state, tok, tokens, i) => state.openNode(nodeType, await attrs(spec, tok, tokens, i))
					: (state) => state.openNode(nodeType, { ...spec.attrs });

				// As in HTML, a close also ends what was left open inside its node (`<div>` in a table cell).
				// A close whose node is not open is half of a pair cut by a sync conflict: skip it.
				handlers[`${type}_close`] = (state) => {
					if (!state.isOpen(nodeType)) return;
					while (state.top().type !== nodeType) state.closeNode();
					state.closeNode();
				};
			}
		} else if (spec.node) {
			const nodeType = (schema as any).nodeType(spec.node);
			handlers[type] = hasDynamicAttrs
				? async (state, tok, tokens, i) => state.addNode(nodeType, await attrs(spec, tok, tokens, i))
				: (state) => state.addNode(nodeType, { ...spec.attrs });
		} else if (spec.mark) {
			const markType = schema.marks[spec.mark];
			if (noCloseToken(spec, type)) {
				handlers[type] = hasDynamicAttrs
					? async (state, tok, tokens, i) => {
							state.openMark(markType.create(await attrs(spec, tok, tokens, i)));
							state.addText(withoutTrailingNewline(tok.content));
							state.closeMark(markType);
						}
					: (state, tok) => {
							state.openMark(markType.create({ ...spec.attrs }));
							state.addText(withoutTrailingNewline(tok.content));
							state.closeMark(markType);
						};
			} else {
				handlers[`${type}_open`] = hasDynamicAttrs
					? async (state, tok, tokens, i) =>
							state.openMark(markType.create(await attrs(spec, tok, tokens, i)))
					: (state) => state.openMark(markType.create({ ...spec.attrs }));
				handlers[`${type}_close`] = (state) => state.closeMark(markType);
			}
		} else if (spec.ignore) {
			if (noCloseToken(spec, type)) {
				handlers[type] = noOp;
			} else {
				handlers[`${type}_open`] = noOp;
				handlers[`${type}_close`] = noOp;
			}
		} else {
			throw new RangeError(`Unrecognized parsing spec ${JSON.stringify(spec)}`);
		}
	}

	handlers.text = (state, tok) => state.addText(tok.content);
	handlers.inline = async (state, tok) => await state.parseTokens(tok.children);
	handlers.softbreak = handlers.softbreak || ((state) => state.addText(" "));

	return handlers;
}

export interface ParseSpec {
	/// This token maps to a single node, whose type can be looked up
	/// in the schema under the given name. Exactly one of `node`,
	/// `block`, or `mark` must be set.
	node?: string;

	/// This token (unless `noCloseToken` is true) comes in `_open`
	/// and `_close` variants (which are appended to the base token
	/// name provides a the object property), and wraps a block of
	/// content. The block should be wrapped in a node of the type
	/// named to by the property's value. If the token does not have
	/// `_open` or `_close`, use the `noCloseToken` option.
	block?: string;

	/// This token (again, unless `noCloseToken` is true) also comes
	/// in `_open` and `_close` variants, but should add a mark
	/// (named by the value) to its content, rather than wrapping it
	/// in a node.
	mark?: string;

	/// Attributes for the node or mark. When `getAttrs` is provided,
	/// it takes precedence.
	attrs?: Attrs | null;

	/// A function used to compute the attributes for the node or mark
	/// that takes a [markdown-it
	/// token](https://markdown-it.github.io/markdown-it/#Token) and
	/// returns an attribute object.
	getAttrs?: (token: Token, tokenStream: Token[], index: number) => Attrs | Promise<Attrs>;

	/// Indicates that the [markdown-it
	/// token](https://markdown-it.github.io/markdown-it/#Token) has
	/// no `_open` or `_close` for the nodes. This defaults to `true`
	/// for `code_inline`, `code_block` and `fence`.
	noCloseToken?: boolean;

	/// When true, ignore content for the matched token.
	ignore?: boolean;
}

/// A configuration of a Markdown parser. Such a parser uses
/// [markdown-it](https://github.com/markdown-it/markdown-it) to
/// tokenize a file, and then runs the custom rules it is given over
/// the tokens to create a ProseMirror document tree.
export class MarkdownParser {
	/// @internal
	tokenHandlers: { [token: string]: (stat: MarkdownParseState, token: Token, tokens: Token[], i: number) => void };

	/// Create a parser with the given configuration. You can configure
	/// the markdown-it parser to parse the dialect you want, and provide
	/// a description of the ProseMirror entities those tokens map to in
	/// the `tokens` object, which maps token names to descriptions of
	/// what to do with them. Such a description is an object, and may
	/// have the following properties:
	constructor(
		/// The parser's document schema.
		readonly schema: Schema,
		/// This parser's markdown-it tokenizer.
		readonly tokenizer: MarkdownIt,
		/// The value of the `tokens` object used to construct this
		/// parser. Can be useful to copy and modify to base other parsers
		/// on.
		readonly tokens: { [name: string]: ParseSpec },
	) {
		this.tokenHandlers = tokenHandlers(schema, tokens);
	}

	/// Parse a string as [CommonMark](http://commonmark.org/) markup,
	/// and create a ProseMirror document as prescribed by this parser's
	/// rules.
	async parse(content: string | Token[]) {
		const state = new MarkdownParseState(this.schema, this.tokenHandlers);
		let doc: Node;
		// The closing of what the loop left open can fail too, so the whole run is wrapped.
		try {
			await state.parseTokens(typeof content === "string" ? this.tokenizer.parse(content, {}) : content);
			do {
				doc = state.closeNode();
			} while (state.stack.length);
		} catch (e) {
			throw new MarkdownParseError(e as Error, state.line, state.mismatch);
		}
		return doc || this.schema.topNodeType.createAndFill();
	}
}

// function listIsTight(tokens: readonly Token[], i: number) {
// 	while (++i < tokens.length) if (tokens[i].type != "list_item_open") return tokens[i].hidden;
// 	return false;
// }

// export const defaultMarkdownParser = new MarkdownParser(schema, markdownit("commonmark", { html: false }), tokens);
