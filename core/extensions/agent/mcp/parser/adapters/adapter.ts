import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type { AgentFileHandler } from "../agentFileHandler";

export type CopiedFile = { from: string; to: string };

export type UnreferencedFile = { storageHref: string; agentHref: string };

export type ArticleAdapterContext = {
	app: Application;
	ctx: Context;
	commands: CommandTree;
	catalog: ContextualCatalog;
	item: Article | Category;
	sessionId?: string;
	fileHandles?: AgentFileHandler;
	copiedFiles: CopiedFile[];
	copyWrite?: { copiedPaths: string[]; props?: Record<string, unknown>; postSave?: (() => Promise<void>)[] };
	unreferencedFiles: UnreferencedFile[];
	propsChanged: boolean;
	embeddingChain: string[];
};

export interface ArticleAdapter {
	expandToAgentView(storageMarkdown: string, context: ArticleAdapterContext): Promise<string>;
	applyAgentViewToStorage(agentMarkdown: string, context: ArticleAdapterContext): Promise<string>;
}

export const readLinkedText = async (
	context: ArticleAdapterContext,
	articlePath: string,
	src: string,
): Promise<string | null> => {
	const getCmd = context.commands.article.resource.get;
	const args = getCmd.params(
		context.ctx,
		{ src, articlePath, catalogName: context.catalog.name, mimeType: MimeTypes.text },
		undefined,
	);
	const res = (await getCmd.do(args)) as { hashItem?: { getContent: () => Promise<string> } } | undefined;
	return res?.hashItem ? ((await res.hashItem.getContent()) ?? "") : null;
};

export const formatTagAttrs = (attrs: Record<string, string>): string =>
	Object.entries(attrs)
		.map(([key, value]) => ` ${key}="${value}"`)
		.join("");

export const replaceTags = async (
	source: string,
	pattern: RegExp,
	replace: (match: RegExpExecArray) => Promise<string>,
): Promise<string> => {
	const parts: string[] = [];
	let lastIndex = 0;
	const re = new RegExp(pattern.source, pattern.flags);
	let match = re.exec(source);
	while (match !== null) {
		parts.push(source.slice(lastIndex, match.index));
		parts.push(await replace(match));
		lastIndex = match.index + match[0].length;
		match = re.exec(source);
	}
	parts.push(source.slice(lastIndex));
	return parts.join("");
};

const leadingWhitespace = (line: string) => line.length - line.trimStart().length;

const lineIndentAt = (source: string, index: number): string => {
	const line = source.slice(source.lastIndexOf("\n", index - 1) + 1, index);
	return line.slice(0, leadingWhitespace(line));
};

const blockIndent = (block: string, lineIndent: string): string => {
	const [, ...rest] = block.split("\n");
	const indents = rest.filter((line) => line.trim()).map(leadingWhitespace);
	return lineIndent.slice(0, Math.min(lineIndent.length, ...indents));
};

const removeIndent = (block: string, indent: string): string => {
	const [first, ...rest] = block.split("\n");
	return [first, ...rest.map((line) => (line.trim() ? line.slice(indent.length) : line))].join("\n");
};

export const addIndent = (block: string, indent: string): string => {
	const [first, ...rest] = block.split("\n");
	return [first, ...rest.map((line) => (line.trim() ? indent + line : line))].join("\n");
};

export const replaceIndentedTags = (
	source: string,
	pattern: RegExp,
	replace: (match: RegExpExecArray) => Promise<string>,
): Promise<string> =>
	replaceTags(source, pattern, async (match) => {
		const indent = blockIndent(match[0], lineIndentAt(source, match.index));
		const unindented = new RegExp(pattern.source, pattern.flags.replace("g", "")).exec(
			removeIndent(match[0], indent),
		)!;
		return addIndent(await replace(unindented), indent);
	});
