import MagicString from "magic-string";
import { parseAst } from "rollup/parseAst";
import type { Plugin } from "vite";

type Node = { type: string; start: number; end: number; [key: string]: unknown };

const RUNTIME = "@ext/loggers/opentelemetry/web/asyncContext";
const REMEMBER = "__gxS";
const RESTORE = "__gxR";
const REMEMBERED = "__gxC";

const isFunction = (node: Node) =>
	node.type === "FunctionDeclaration" ||
	node.type === "FunctionExpression" ||
	node.type === "ArrowFunctionExpression";

const isNode = (value: unknown): value is Node => typeof (value as Node | null)?.type === "string";

const forEachChild = (node: Node, visit: (child: Node) => void) => {
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) value.filter(isNode).forEach(visit);
		else if (isNode(value)) visit(value);
	}
};

const resumesInBody = (fn: Node): boolean => {
	let resumes = false;
	const look = (node: Node) => {
		if (resumes || isFunction(node)) return;
		const isAsyncLoop = node.type === "ForOfStatement" && node.await;
		if (node.type === "AwaitExpression" || node.type === "YieldExpression" || isAsyncLoop) resumes = true;
		else forEachChild(node, look);
	};
	forEachChild(fn.body as Node, look);
	if (!resumes && (fn.body as Node).type !== "BlockStatement") look(fn.body as Node);
	return resumes;
};

/**
 * A rejected `await` skips the call wrapped around it, so `catch`, `finally` and the body of `for await` restore
 * the context on their own. One remembered value is enough: `context.with` is synchronous, so the context of an
 * async function's body never changes during its life.
 */
export const restoreContextAfterAwait = (code: string, sourceId?: string) => {
	if (!code.includes("await") && !code.includes("yield")) return null;

	const edit = new MagicString(code);
	let changed = false;
	const labeledLoops = new Map<Node, Node>();

	const restoreAtStartOf = (block: Node) => edit.appendLeft(block.start + 1, `${RESTORE}(0,${REMEMBERED});`);

	// Closers go in after the children's: at a shared end position `appendRight` keeps the order of the calls.
	const visit = (node: Node, inTracked: boolean) => {
		if (isFunction(node)) {
			const tracked = Boolean(node.async) && resumesInBody(node);
			const body = node.body as Node;
			const hasBlock = body.type === "BlockStatement";
			if (tracked) {
				changed = true;
				if (hasBlock) {
					edit.appendLeft(body.start + 1, `const ${REMEMBERED}=${REMEMBER}();`);
				} else {
					const arrow = code.lastIndexOf("=>", body.start);
					edit.appendLeft(arrow + 2, `{const ${REMEMBERED}=${REMEMBER}();return `);
				}
			}
			forEachChild(node, (child) => visit(child, tracked));
			if (tracked && !hasBlock) edit.appendRight(node.end, "}");
			return;
		}

		const visitChildren = () => forEachChild(node, (child) => visit(child, inTracked));
		if (!inTracked) return visitChildren();

		if (node.type === "AwaitExpression" || node.type === "YieldExpression") {
			edit.appendLeft(node.start, `${RESTORE}(`);
			visitChildren();
			edit.appendRight(node.end, `,${REMEMBERED})`);
		} else if (node.type === "ForOfStatement" && node.await) {
			const body = node.body as Node;
			const hasBlock = body.type === "BlockStatement";
			// A block between a label and its loop would make the label a block's, which `continue` cannot name.
			const wrapped = labeledLoops.get(node) ?? node;
			edit.appendLeft(wrapped.start, "{");
			if (hasBlock) restoreAtStartOf(body);
			else edit.appendLeft(body.start, `{${RESTORE}(0,${REMEMBERED});`);
			visitChildren();
			if (!hasBlock) edit.appendRight(body.end, "}");
			edit.appendRight(wrapped.end, `;${RESTORE}(0,${REMEMBERED});}`);
		} else {
			if (node.type === "LabeledStatement") labeledLoops.set(node.body as Node, node);
			if (node.type === "CatchClause") restoreAtStartOf(node.body as Node);
			if (node.type === "TryStatement" && node.finalizer) restoreAtStartOf(node.finalizer as Node);
			visitChildren();
		}
	};

	visit(parseAst(code) as unknown as Node, false);
	if (!changed) return null;

	edit.prepend(`import{rememberContext as ${REMEMBER},restoreContext as ${RESTORE}}from"${RUNTIME}";`);
	return { code: edit.toString(), map: edit.generateMap({ hires: true, source: sourceId, includeContent: true }) };
};

/** Keeps the tracing context across a native `await` in the app's own code. See `web/asyncContext.ts`. */
export const asyncContextPlugin = (): Plugin => ({
	name: "async-context",
	enforce: "post",
	transform(code, id, options) {
		// A server build carries the context in AsyncLocalStorage.
		if (options?.ssr) return null;
		const file = id.split("?")[0];
		// The dev server bundles the dependencies ahead into its cache folder: they are not the app's own code.
		const isOwnCode =
			/\.[cm]?[jt]sx?$/.test(file) &&
			!file.includes("/node_modules/") &&
			!file.includes("/.cache/vite/") &&
			!file.includes("\0");
		if (!isOwnCode || file.endsWith("/web/asyncContext.ts")) return null;
		return restoreContextAfterAwait(code, file);
	},
});
