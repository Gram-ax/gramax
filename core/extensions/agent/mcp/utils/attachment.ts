import Path from "@core/FileProvider/Path/Path";
import assert from "assert";
import { agentConfig } from "../../core/agentConfig";
import { getAgentMode } from "../../core/agentMode";
import type { AgentAttachmentInput } from "../../core/attachmentStore";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { MarkdownDocumentParser } from "../parser";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { AgentFileHandler, type FileTarget } from "../parser/agentFileHandler";
import type { ToolExecutionContext } from "../tool";
import { HttpRequest, type HttpRequestResult } from "./httpRequest";

export type AttachmentPath = { kind: "url"; url: string } | { kind: "file"; address: string };

export type TextAttachmentResult =
	| { attachmentItemPath: string; text: string }
	| {
			attachmentItemPath: string;
			message: string;
			headings: ReturnType<typeof MarkdownDocumentParser.getHeadingHierarchy>;
	  };

export class Attachment {
	private constructor() {}

	static parsePath(attachmentItemPath: string): AttachmentPath {
		const trimmed = attachmentItemPath
			.trim()
			.replace(/^<([\s\S]*)>$/, "$1")
			.trim();
		assert(trimmed, "attachmentItemPath is required");
		const readOnly = getAgentMode() === "readOnly";

		if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
			assert(!readOnly, "attachmentItemPath must be @resources/r<n>");
			const parsed = new URL(trimmed);
			assert(
				parsed.protocol === "http:" || parsed.protocol === "https:",
				`Only http and https URLs are supported, got: ${parsed.protocol}`,
			);
			return { kind: "url", url: parsed.toString() };
		}

		const hashIndex = trimmed.indexOf("#");
		const path = (hashIndex === -1 ? trimmed : trimmed.slice(0, hashIndex)).trim();
		if (AgentFileHandler.isAddress(path)) {
			assert(
				!readOnly || path.startsWith(`${agentConfig.resourcePrefix}/r`),
				"attachmentItemPath must be @resources/r<n>",
			);
			return { kind: "file", address: path };
		}
		assert(!LinkAdapter.isFileAlias(path), `${path}: ${MCP_PROMPT_MAP.fileAddress.byName}`);
		throw new Error(
			readOnly
				? "attachmentItemPath must be @resources/r<n>"
				: "attachmentItemPath must be @attachments/a<n>, @resources/r<n>, or http(s) URL",
		);
	}

	static resolveFile(
		{ app, sessionId }: Pick<ToolExecutionContext, "app" | "sessionId">,
		address: string,
	): FileTarget {
		const fileHandles = app.agentManager.sessions.fileHandles(sessionId);
		assert(fileHandles, `${address}: ${MCP_PROMPT_MAP.fileAddress.unknown}`);
		return fileHandles.resolve(address);
	}

	static async load(
		parsed: AttachmentPath,
		{ app, ctx, commands, sessionId }: ToolExecutionContext,
	): Promise<{ filename: string; bytes: Uint8Array; mime?: string }> {
		if (parsed.kind === "url") {
			assert(getAgentMode() !== "readOnly", "External URLs are not allowed in read-only mode");
			let response: HttpRequestResult;
			try {
				response = await HttpRequest.request({ url: parsed.url });
			} catch (e) {
				throw new Error(HttpRequest.describeFailure(e));
			}
			assert(response.ok, `HTTP request failed: ${response.status} ${parsed.url}`);
			assert(response.bytes, "HTTP response has no bytes");
			return {
				filename: response.filename,
				bytes: response.bytes,
				mime: response.contentType?.split(";")[0].trim().toLowerCase(),
			};
		}

		const target = Attachment.resolveFile({ app, sessionId }, parsed.address);
		if (target.kind === "attachment") {
			assert(getAgentMode() !== "readOnly", "Chat attachments are not allowed in read-only mode");
			assert(sessionId, "Session is required for attachment");
			const attachment = await app.agentManager.attachments.read(sessionId, target.storagePath);
			assert(attachment, `${parsed.address}: ${MCP_PROMPT_MAP.fileAddress.missing}`);
			return attachment;
		}

		return {
			filename: target.resourceName,
			bytes: Uint8Array.from(await LinkAdapter.readResource({ app, ctx, commands }, target)),
		};
	}

	static baseName(parsed: AttachmentPath, context: Pick<ToolExecutionContext, "app" | "sessionId">): string {
		if (parsed.kind === "url") return new Path(new URL(parsed.url).pathname).name ?? "";
		const target = Attachment.resolveFile(context, parsed.address);
		return new Path(target.kind === "attachment" ? target.filename : target.resourceName).name ?? "";
	}

	static async saveBytes(
		context: ToolExecutionContext,
		filename: string,
		mime: string,
		bytes: Uint8Array,
	): Promise<string> {
		return Attachment._put(context, { name: filename, mime, size: bytes.byteLength, content: bytes });
	}

	static async saveText(
		context: ToolExecutionContext,
		filename: string,
		text: string,
	): Promise<TextAttachmentResult> {
		const attachmentItemPath = await Attachment._put(context, {
			name: filename,
			mime: "text/markdown",
			size: Buffer.byteLength(text),
			content: text,
			contentEncoding: "utf-8",
		});
		if (text.length <= agentConfig.readMaxChars) return { attachmentItemPath, text };
		return {
			attachmentItemPath,
			message: MCP_PROMPT_MAP.textAttachment.tooLarge,
			headings: MarkdownDocumentParser.getHeadingHierarchy(text),
		};
	}

	private static async _put({ app, sessionId }: ToolExecutionContext, input: AgentAttachmentInput): Promise<string> {
		assert(getAgentMode() !== "readOnly", "Chat attachments are not allowed in read-only mode");
		const fileHandles = app.agentManager.sessions.fileHandles(sessionId);
		assert(sessionId && fileHandles, "Session is required for attachment");
		const [saved] = await app.agentManager.attachments.put(sessionId, [input]);
		return fileHandles.issue({
			kind: "attachment",
			storagePath: saved.storagePath,
			filename: saved.originalFilename,
		});
	}
}
