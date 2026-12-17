import { awaitPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import assert from "assert";
import { z } from "zod";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { AgentArticleParser } from "../parser";
import { addIndent, replaceTags } from "../parser/adapters/adapter";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { AgentFileHandler } from "../parser/agentFileHandler";
import { MarkdownDocumentParser } from "../parser/markdownParser";
import type { ToolExecutionContext } from "../tool";
import { Attachment } from "../utils/attachment";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { DocumentRevisionStore, documentRevision, firstBodyLine } from "../utils/documentRevision";
import { readDocumentText } from "./readDocument";

const rangeSchema = z.object({
	fromLine: z.number().int().positive(),
	toLine: z.number().int().positive(),
});
const copySourceSchema = z.discriminatedUnion("type", [
	rangeSchema
		.extend({ type: z.literal("catalogItem"), catalogName: z.string().min(1), itemPath: z.string() })
		.strict(),
	rangeSchema.extend({ type: z.literal("attachment"), attachmentItemPath: z.string().min(1) }).strict(),
]);
const sourceNotRead = "Source has not been read yet. Read the source first and select the line range";
const sourceConflict = "Source changed since it was last read. Read the source again and select the new line range";
const metadataTags = /<\/?(?:fragment|comment|message)\b|\[fragment:/gi;
const relativeIncludes = /\[include:|<include(?=[\s/>])/gi;
const diagramBlocks = /<(mermaid|drawio)(\s[^>]*?)(?<!\/)>([\s\S]*?)<\/\1>/gi;
const diagramTags = /<\/?(?:mermaid|drawio)\b/gi;
const copyLink = /\[[^\]\r\n]*\]\(<?(@copy\/[^)\r\n]*?)>?\)/g;
const copyAddress = /^@copy\/(.+)#L(\d+)-L(\d+)$/;

function lineOffsets(text: string): number[] {
	return [0, ...Array.from(text.matchAll(/\n/g), (match) => match.index + 1)];
}

function assertBoundaries(body: string, ...boundaries: number[]) {
	const allowed = new Set(MarkdownDocumentParser.blockBoundaries(body));
	assert(
		boundaries.every((offset) => allowed.has(offset)),
		"Use a line at a Markdown block boundary",
	);
}

function selectRange(
	markdown: string,
	fromLine: number,
	toLine: number,
	isMarkdown: boolean,
	sameItem: boolean,
): string {
	const offsets = lineOffsets(markdown);
	const bodyLine = isMarkdown ? firstBodyLine(markdown) : 1;
	assert(fromLine >= bodyLine, `Source range includes frontmatter. Body starts at line ${bodyLine}`);
	assert(
		fromLine <= toLine && toLine <= offsets.length,
		`Source range must be within lines ${bodyLine}–${offsets.length}`,
	);
	const start = offsets[fromLine - 1]!;
	const next = offsets[toLine] ?? markdown.length;
	if (isMarkdown) {
		const bodyStart = offsets[bodyLine - 1]!;
		assertBoundaries(markdown.slice(bodyStart), start - bodyStart, next - bodyStart);
		const code = MarkdownDocumentParser.getCodeRanges(markdown);
		const isSelected = ({ index }: RegExpMatchArray) =>
			start <= index && index < next && !code.some((range) => range.start <= index && index < range.end);
		const metadata = [...markdown.matchAll(metadataTags)].find(isSelected);
		if (metadata)
			throw new Error(
				`Select lines without fragment or comment markup at line ${lineOffsets(markdown.slice(0, metadata.index)).length}`,
			);
		assert(
			sameItem || ![...markdown.matchAll(relativeIncludes)].some(isSelected),
			"Copy a range without relative includes",
		);
	}
	const content = markdown
		.slice(start, offsets[toLine] === undefined ? next : next - 1)
		.replace(/\r\n?/g, "\n")
		.replace(/^(?:[ \t]*\n)+|\n(?:[ \t]*\n)*[ \t]*$/g, "");
	assert(content.trim(), "Source range is empty");
	return content;
}

function pasteText(content: string): string {
	return content
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/[\\`*_{}[\]()#+\-.!|~]/g, "\\$&");
}

async function collapseLinkedDiagrams(markdown: string): Promise<string> {
	const code = MarkdownDocumentParser.getCodeRanges(markdown);
	const collapsed = await replaceTags(markdown, diagramBlocks, async (match) => {
		if (code.some(({ start, end }) => start <= match.index && match.index < end)) return match[0];
		const path = MarkdownDocumentParser.parseXmlAttrs(match[2]!).path;
		assert(
			path && AgentFileHandler.isAddress(path),
			"Copy a diagram with its file address, or select different lines",
		);
		return `<${match[1]}${match[2]} />`;
	});
	const remainingCode = MarkdownDocumentParser.getCodeRanges(collapsed);
	for (const match of collapsed.matchAll(diagramTags)) {
		if (remainingCode.some(({ start, end }) => start <= match.index && match.index < end)) continue;
		assert(/^<(?:mermaid|drawio)\b[^>]*\/>/i.test(collapsed.slice(match.index)), "Select the entire diagram");
	}
	return collapsed;
}

async function readCopySource(
	context: ToolExecutionContext,
	source: z.infer<typeof copySourceSchema>,
	target: { catalogName: string; path: string; markdown?: string },
) {
	const { app, ctx, commands, sessionId } = context;
	let sourceMarkdown: string;
	let revisionKey: string;
	let isMarkdown = true;
	let isPdf = false;
	let sameItem = false;
	if (source.type === "catalogItem") {
		const sourceCatalog = await CatalogItemLookup.getReadableCatalog(app, ctx, source.catalogName);
		const resolved =
			sourceCatalog &&
			(await CatalogItemLookup.resolveReadable(ctx, sourceCatalog, source.catalogName, source.itemPath));
		assert(sourceCatalog && resolved, AgentResourcesProvider.notFoundMessage(source.catalogName, source.itemPath));
		revisionKey = DocumentRevisionStore.catalogItemKey(sourceCatalog.name, resolved.item.ref.path.value);
		sameItem = sourceCatalog.name === target.catalogName && resolved.item.ref.path.value === target.path;
		if (sameItem && target.markdown !== undefined) sourceMarkdown = target.markdown;
		else {
			await awaitPendingArticleWrite(sourceCatalog.name, resolved.item.ref.path.value);
			const reader = await AgentArticleParser.open(app, ctx, commands, sourceCatalog, resolved.item, sessionId);
			sourceMarkdown = await reader.getMarkdownForAgent();
		}
	} else {
		const attachment = Attachment.parsePath(source.attachmentItemPath);
		assert(attachment.kind === "file", "Use a file address from the current session");
		revisionKey = DocumentRevisionStore.documentKey(source.attachmentItemPath);
		const document = await readDocumentText(context, attachment);
		assert(!document.diagram, "Copy a diagram using its file link in a source article");
		isMarkdown = document.isMarkdown;
		isPdf = /\.pdf$/i.test(document.filename);
		sourceMarkdown = document.content;
	}
	const sourceHandles = source.type === "catalogItem" ? app.agentManager.sessions.fileHandles(sessionId) : undefined;
	const expectedRevision = app.agentManager.sessions.documentRevisions?.(sessionId)?.lastRead(revisionKey);
	assert(expectedRevision !== undefined, sourceNotRead);
	assert((await documentRevision(sourceMarkdown, sourceHandles)) === expectedRevision, sourceConflict);
	const selected = selectRange(sourceMarkdown, source.fromLine, source.toLine, isMarkdown, sameItem);
	if (isPdf) {
		assert(
			!selected
				.split("\n")
				.some(
					(line) => line === MCP_PROMPT_MAP.pdfPage.noText || /^# \[PDF: страница \d+ из \d+\]$/.test(line),
				),
			"Select PDF text without the page header or no-text marker",
		);
	}
	return { selected, isMarkdown, sameItem };
}

export function hasCopyLinks(markdown: string): boolean {
	return markdown.includes("@copy/") && markdown.search(copyLink) !== -1;
}

export async function expandCopyLinks(
	context: ToolExecutionContext,
	markdown: string,
	target: {
		catalogName: string;
		path: string;
		markdown?: string;
		usesTemplate?: boolean;
		headingSectionStart?: number;
	},
	replacements?: { start: number; end: number }[],
): Promise<string> {
	if (!hasCopyLinks(markdown)) return markdown;
	const code = MarkdownDocumentParser.getCodeRanges(markdown);
	const bodyOffset = lineOffsets(markdown)[firstBodyLine(markdown) - 1] ?? markdown.length;
	const body = markdown.slice(bodyOffset);
	const headingStart = target.headingSectionStart;
	const boundaries = new Set(
		MarkdownDocumentParser.blockBoundaries(
			body,
			headingStart === undefined ? undefined : headingStart - bodyOffset,
		),
	);
	return replaceTags(markdown, copyLink, async (match) => {
		const [link, href] = match;
		const start = match.index;
		const end = start + link.length;
		if (replacements && !replacements.some((range) => range.start <= start && end <= range.end)) return link;
		if (code.some((range) => range.start <= start && start < range.end)) return link;
		assert(start >= bodyOffset, "Put @copy links in the Markdown body, after frontmatter");
		assert(!target.usesTemplate, "The target article uses a template and its body cannot be edited directly");
		const lineStart = markdown.lastIndexOf("\n", start - 1) + 1;
		const indent = markdown.slice(lineStart, start);
		const before = markdown.slice(bodyOffset, lineStart);
		const after = markdown.slice(end);
		assert(
			(headingStart === undefined ? !indent : /^[\t ]*$/.test(indent)) &&
				boundaries.has(lineStart - bodyOffset) &&
				(!before.trim() || /\n[\t ]*\r?\n$/.test(before)) &&
				(/^[\t ]*\r?(?:\n[\t ]*\r?(?:\n|$)|$)/.test(after) ||
					(headingStart !== undefined && /^[\t ]*\r?\n[\t ]*<\/[\w-]+>[\t ]*\r?(?:\n|$)/.test(after))),
			"Put each @copy link on its own line with a blank line between it and surrounding Markdown",
		);
		const address = copyAddress.exec(href!);
		assert(address, "Use @copy/<address>#L<fromLine>-L<toLine>");
		const [, path, fromLine, toLine] = address;
		const [catalogName, ...itemPath] = decodeURIComponent(path!).split("/");
		const range = { fromLine: Number(fromLine), toLine: Number(toLine) };
		const source = copySourceSchema.parse(
			catalogName === "@attachments"
				? { ...range, type: "attachment", attachmentItemPath: [catalogName, ...itemPath].join("/") }
				: { ...range, type: "catalogItem", catalogName, itemPath: itemPath.join("/") },
		);
		const { selected, isMarkdown, sameItem } = await readCopySource(context, source, target);
		if (!isMarkdown) return addIndent(pasteText(selected), indent);
		const copied = await collapseLinkedDiagrams(selected);
		await LinkAdapter.validateCopiedLinks(copied, sameItem);
		return addIndent(copied, indent);
	});
}
