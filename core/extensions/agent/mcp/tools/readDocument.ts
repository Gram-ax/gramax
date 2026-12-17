import { agentConfig } from "../../core/agentConfig";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { FileConverter, MarkdownDocumentParser } from "../parser";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { Attachment, type AttachmentPath } from "../utils/attachment";
import { DocumentRevisionStore, documentRevision, firstBodyLine } from "../utils/documentRevision";
import { LineRange, type LineRangeInput } from "../utils/lines";

type ReadDocumentInput = LineRangeInput & {
	attachmentItemPath: string;
	headingId?: string;
};

export async function readDocumentText(context: ToolExecutionContext, path: AttachmentPath) {
	const { filename, bytes } = await Attachment.load(path, context);
	const diagram = await FileConverter.readDiagram(filename, bytes);
	if (diagram === null && FileConverter.isImage(filename)) throw new Error(MCP_PROMPT_MAP.readDocument.image);
	return {
		filename,
		isMarkdown: /\.(?:md|markdown)$/i.test(filename),
		diagram: diagram !== null,
		content: diagram ?? (await FileConverter.toAgentText(filename, bytes)),
	};
}

export async function runReadDocument(context: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { attachmentItemPath, headingId, fromLine, toLine } = context.input as ReadDocumentInput;
	const range: LineRangeInput = { fromLine, toLine };
	try {
		LineRange.assertValid(range, headingId);

		const parsed = Attachment.parsePath(attachmentItemPath);
		const { content: raw, isMarkdown } = await readDocumentText(context, parsed);
		const bodyLine = isMarkdown ? firstBodyLine(raw) : 1;
		const resolvedItemPath = attachmentItemPath.trim();
		const revisions = context.app.agentManager.sessions.documentRevisions?.(context.sessionId);

		if (LineRange.has(range)) {
			const slice = LineRange.apply(raw, range);
			if (slice.content.length > agentConfig.readMaxChars) {
				return ok({ message: MCP_PROMPT_MAP.readDocument.rangeTooLarge, totalLines: slice.totalLines });
			}
			revisions?.recordRead(DocumentRevisionStore.documentKey(resolvedItemPath), await documentRevision(raw));
			return ok({
				attachmentItemPath: resolvedItemPath,
				...slice,
				firstBodyLine: bodyLine,
			});
		}

		const content = headingId ? MarkdownDocumentParser.getHeadingSectionMarkdown(raw, headingId) : raw;
		if (content.length > agentConfig.readMaxChars) {
			return ok({
				message: MCP_PROMPT_MAP.readDocument.tooLarge,
				headings: MarkdownDocumentParser.getHeadingHierarchy(raw),
			});
		}

		revisions?.recordRead(DocumentRevisionStore.documentKey(resolvedItemPath), await documentRevision(raw));
		return ok({
			attachmentItemPath: resolvedItemPath,
			content,
			totalLines: raw.split("\n").length,
			firstBodyLine: bodyLine,
		});
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		if (msg === MCP_PROMPT_MAP.readDocument.image) return fail(msg);
		return fail(`Failed to read document: ${msg}`);
	}
}
