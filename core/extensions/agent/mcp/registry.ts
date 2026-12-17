import type { CommandTree } from "@app/commands";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { agentBrowserConfig } from "../browser/config";
import { getAgentMode } from "../core/agentMode";
import type { AgentLlmClient } from "../llm/agentLlmClient";
import { getToolsDescriptions } from "../prompts";
import { type AgentToolCallPolicy, allowAllAgentToolCallPolicy } from "./policy";
import {
	fail,
	type ToolAvailability,
	type ToolDefinition,
	type ToolExecutionContext,
	type ToolExecutionResult,
} from "./tool";
import { runBrowserClick } from "./tools/browserClick";
import { runBrowserNavigate } from "./tools/browserNavigate";
import { runBrowserReadElement } from "./tools/browserReadElement";
import { runBrowserReadPage } from "./tools/browserReadPage";
import { runBrowserScroll } from "./tools/browserScroll";
import { runBrowserType } from "./tools/browserType";
import { runSearchWeb } from "./tools/browserWebSearch";
import { runCompactContext } from "./tools/compactContext";
import { runCreateCatalogItem } from "./tools/createCatalogItem";
import { runDeleteCatalogItem } from "./tools/deleteCatalogItem";
import { runGetCatalogItemHeadings } from "./tools/getCatalogItemHeadings";
import { runGetFilesNavigation } from "./tools/getFilesNavigation";
import { runGetNavigation } from "./tools/getNavigation";
import { runGitBranch } from "./tools/gitBranch";
import { runGitDiscard } from "./tools/gitDiscard";
import { runGitInspect } from "./tools/gitInspect";
import { runGitRestore } from "./tools/gitRestore";
import { HTTP_METHODS, runHttpRequest } from "./tools/httpRequest";
import { runListCatalogs } from "./tools/listCatalogs";
import { MAIL_ATTACHMENT_ENCODINGS, runMailRequest } from "./tools/mailRequest";
import { runMoveCatalogItem } from "./tools/moveCatalogItem";
import { runReadCatalogItem } from "./tools/readCatalogItem";
import { runReadDocument } from "./tools/readDocument";
import { runReadFile } from "./tools/readFile";
import { getImageRecognitionEndpoint, runRecognizeImage } from "./tools/recognizeImage";
import { runReplaceCatalogItem } from "./tools/replaceCatalogItem";
import { runSaveChatAttachment } from "./tools/saveChatAttachment";
import { runSearchCatalogs } from "./tools/searchCatalogs";
import { runSearchFiles } from "./tools/searchFiles";
import { runTranscribeAudio } from "./tools/transcribeAudio";
import { runWriteCatalogItem } from "./tools/writeCatalogItem";

const isTauri = () => getExecutingEnvironment() === "tauri";
const isBrowserAvailable = ({ browserAllowed }: ToolAvailability) => isTauri() && browserAllowed;

export class AgentToolRegistry {
	readonly policy: AgentToolCallPolicy = allowAllAgentToolCallPolicy;
	private readonly _toolsWithSecretResolving = new Set(["http_request", "mail_request"]);

	getTools(availability: ToolAvailability): ToolDefinition[] {
		const readOnly = getAgentMode() === "readOnly";
		return this._createTools(getToolsDescriptions()).filter(
			(tool) => (!readOnly || tool.readOnly) && (tool.isAvailable?.(availability) ?? true),
		);
	}

	async executeTool(
		tools: ToolDefinition[],
		name: string,
		input: unknown,
		app: Application,
		ctx: Context,
		commands: CommandTree,
		sessionId?: string,
		llmClient?: AgentLlmClient,
		onUsage?: ToolExecutionContext["onUsage"],
		signal?: AbortSignal,
	): Promise<ToolExecutionResult> {
		const session = sessionId ? app.agentManager.sessions.get(sessionId) : null;
		const tool = tools.find((tool) => tool.name === name);
		if (!tool) return fail(`Unknown tool name: ${name}`);
		let toolInput = input;
		let containsResolvedSecrets = false;
		if (this._toolsWithSecretResolving.has(tool.name)) {
			let secretInput = input;
			let mailAttachment: unknown;
			if (tool.name === "mail_request" && typeof input === "object" && input !== null && "attachment" in input) {
				const { attachment, ...rest } = input;
				mailAttachment = attachment;
				secretInput = rest;
			}
			const serialized = JSON.stringify(secretInput);
			const resolved = app.agentManager.secrets.resolve(serialized);
			containsResolvedSecrets = resolved.text !== serialized;
			if (resolved.missing.length) {
				return fail(`Missing secret: ${resolved.missing.join(", ")}`, { secrets: resolved.missing });
			}
			const parsed = JSON.parse(resolved.text);
			toolInput = mailAttachment === undefined ? parsed : { ...parsed, attachment: mailAttachment };
		}
		const result = await this._executeToolWithAbort(
			() =>
				tool.execute({
					input: toolInput,
					app,
					ctx,
					commands,
					sessionId,
					openCatalogName: session?.openCatalogName ?? undefined,
					openItemPath: session?.openItemPath ?? undefined,
					llmClient,
					tools,
					onUsage,
					signal,
					containsResolvedSecrets,
				}),
			signal,
		);
		if (this._toolsWithSecretResolving.has(tool.name)) {
			return JSON.parse(app.agentManager.secrets.unresolve(JSON.stringify(result)));
		}
		return result;
	}

	private _abortError() {
		return new DOMException("The operation was aborted.", "AbortError");
	}

	private async _executeToolWithAbort<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
		if (signal?.aborted) throw this._abortError();
		if (!signal) return work();

		const pending = work();
		return await new Promise<T>((resolve, reject) => {
			const onAbort = () => {
				cleanup();
				void pending.catch(() => {});
				reject(this._abortError());
			};
			const cleanup = () => signal.removeEventListener("abort", onAbort);
			signal.addEventListener("abort", onAbort, { once: true });
			pending.then(
				(value) => {
					cleanup();
					if (signal.aborted) {
						reject(this._abortError());
						return;
					}
					resolve(value);
				},
				(error) => {
					cleanup();
					if (signal.aborted) {
						reject(this._abortError());
						return;
					}
					reject(error);
				},
			);
		});
	}

	private _createTools(docs: ReturnType<typeof getToolsDescriptions>): ToolDefinition[] {
		const readOnly = getAgentMode() === "readOnly";
		return [
			{
				name: "browser_navigate",
				isAvailable: isBrowserAvailable,
				description: docs.browserNavigate.description,
				inputSchema: {
					type: "object",
					properties: {
						url: { type: "string", description: docs.browserNavigate.input.url },
					},
					required: ["url"],
					additionalProperties: false,
				},
				async execute(context) {
					return runBrowserNavigate(context);
				},
			},
			{
				name: "browser_read_page",
				isAvailable: isBrowserAvailable,
				description: docs.browserReadPage.description,
				inputSchema: { type: "object", properties: {}, additionalProperties: false },
				async execute(context) {
					return runBrowserReadPage(context);
				},
			},
			{
				name: "browser_read_element",
				isAvailable: isBrowserAvailable,
				description: docs.browserReadElement.description,
				inputSchema: {
					type: "object",
					properties: {
						elementId: { type: "string", description: docs.browserReadElement.input.elementId },
					},
					required: ["elementId"],
					additionalProperties: false,
				},
				async execute(context) {
					return runBrowserReadElement(context);
				},
			},
			{
				name: "browser_click",
				isAvailable: isBrowserAvailable,
				description: docs.browserClick.description,
				inputSchema: {
					type: "object",
					properties: {
						elementId: { type: "string", description: docs.browserClick.input.elementId },
					},
					required: ["elementId"],
					additionalProperties: false,
				},
				async execute(context) {
					return runBrowserClick(context);
				},
			},
			{
				name: "browser_type",
				isAvailable: isBrowserAvailable,
				description: docs.browserType.description,
				inputSchema: {
					type: "object",
					properties: {
						elementId: { type: "string", description: docs.browserType.input.elementId },
						text: { type: "string", description: docs.browserType.input.text },
					},
					required: ["elementId", "text"],
					additionalProperties: false,
				},
				async execute(context) {
					return runBrowserType(context);
				},
			},
			{
				name: "browser_scroll",
				isAvailable: isBrowserAvailable,
				description: docs.browserScroll.description,
				inputSchema: { type: "object", properties: {}, additionalProperties: false },
				async execute(context) {
					return runBrowserScroll(context);
				},
			},
			{
				name: "read_document",
				readOnly: true,
				description: readOnly ? docs.readDocument.readOnlyDescription : docs.readDocument.description,
				inputSchema: {
					type: "object",
					properties: {
						attachmentItemPath: {
							type: "string",
							description: readOnly
								? docs.readDocument.input.attachmentItemPathReadOnly
								: docs.readDocument.input.attachmentItemPath,
						},
						headingId: {
							type: "string",
							description: docs.readDocument.input.headingId,
						},
						fromLine: { type: "number", description: docs.readDocument.input.fromLine },
						toLine: { type: "number", description: docs.readDocument.input.toLine },
					},
					required: ["attachmentItemPath"],
					additionalProperties: false,
				},
				async execute(context) {
					return runReadDocument(context);
				},
			},
			{
				name: "list_catalogs",
				readOnly: true,
				description: docs.listCatalogs.description,
				inputSchema: { type: "object", properties: {}, additionalProperties: false },
				async execute(context) {
					return runListCatalogs(context);
				},
			},
			{
				name: "read_catalog_item",
				readOnly: true,
				description: docs.readCatalogItem.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.readCatalogItem.input.catalogName },
						itemPath: { type: "string", description: docs.readCatalogItem.input.itemPath },
						headingId: { type: "string", description: docs.readCatalogItem.input.headingId },
						fromLine: { type: "number", description: docs.readCatalogItem.input.fromLine },
						toLine: { type: "number", description: docs.readCatalogItem.input.toLine },
					},
					required: ["catalogName", "itemPath"],
					additionalProperties: false,
				},
				async execute(context) {
					return runReadCatalogItem(context);
				},
			},
			{
				name: "get_catalog_item_headings",
				readOnly: true,
				description: docs.getCatalogItemHeadings.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.getCatalogItemHeadings.input.catalogName },
						itemPath: { type: "string", description: docs.getCatalogItemHeadings.input.itemPath },
						depth: { type: "number", description: docs.getCatalogItemHeadings.input.depth },
					},
					required: ["catalogName", "itemPath"],
					additionalProperties: false,
				},
				async execute(context) {
					return runGetCatalogItemHeadings(context);
				},
			},
			{
				name: "search_catalogs",
				readOnly: true,
				description: docs.searchCatalogs.description,
				inputSchema: {
					type: "object",
					properties: {
						query: { type: "string", description: docs.searchCatalogs.input.query },
						...(readOnly
							? {}
							: { fragment: { type: "string", description: docs.searchCatalogs.input.fragment } }),
						catalogName: { type: "string", description: docs.searchCatalogs.input.catalogName },
						itemPath: { type: "string", description: docs.searchCatalogs.input.itemPath },
						recursive: { type: "boolean", description: docs.searchCatalogs.input.recursive },
						regex: { type: "boolean", description: docs.searchCatalogs.input.regex },
						maxHits: { type: "number", description: docs.searchCatalogs.input.maxHits },
						maxMatches: { type: "number", description: docs.searchCatalogs.input.maxMatches },
					},
					required: readOnly ? ["query"] : [],
					additionalProperties: false,
				},
				async execute(context) {
					return runSearchCatalogs(context);
				},
			},
			{
				name: "get_navigation",
				readOnly: true,
				description: docs.getNavigation.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.getNavigation.input.catalogName },
						itemPath: { type: "string", description: docs.getNavigation.input.itemPath },
						depth: { type: "number", description: docs.getNavigation.input.depth },
					},
					required: ["catalogName"],
					additionalProperties: false,
				},
				async execute(context) {
					return runGetNavigation(context);
				},
			},
			{
				name: "delete_catalog_item",
				description: docs.deleteCatalogItem.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.deleteCatalogItem.input.catalogName },
						itemPath: { type: "string", description: docs.deleteCatalogItem.input.itemPath },
					},
					required: ["catalogName", "itemPath"],
					additionalProperties: false,
				},
				async execute(context) {
					return runDeleteCatalogItem(context);
				},
			},
			{
				name: "move_catalog_item",
				description: docs.moveCatalogItem.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.moveCatalogItem.input.catalogName },
						fromItemPath: { type: "string", description: docs.moveCatalogItem.input.fromItemPath },
						toItemPath: { type: "string", description: docs.moveCatalogItem.input.toItemPath },
					},
					required: ["catalogName", "fromItemPath", "toItemPath"],
					additionalProperties: false,
				},
				async execute(context) {
					return runMoveCatalogItem(context);
				},
			},
			{
				name: "create_catalog_item",
				description: docs.createCatalogItem.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.createCatalogItem.input.catalogName },
						itemPath: { type: "string", description: docs.createCatalogItem.input.itemPath },
						title: { type: "string", description: docs.createCatalogItem.input.title },
					},
					required: ["catalogName", "itemPath", "title"],
					additionalProperties: false,
				},
				async execute(context) {
					return runCreateCatalogItem(context);
				},
			},
			{
				name: "write_catalog_item",
				description: docs.writeCatalogItem.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.writeCatalogItem.input.catalogName },
						itemPath: { type: "string", description: docs.writeCatalogItem.input.itemPath },
						content: { type: "string", description: docs.writeCatalogItem.input.content },
						headingId: { type: "string", description: docs.writeCatalogItem.input.headingId },
					},
					required: ["catalogName", "itemPath", "content"],
					additionalProperties: false,
				},
				async execute(context) {
					return runWriteCatalogItem(context);
				},
			},
			{
				name: "replace_catalog_item",
				description: docs.replaceCatalogItem.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.replaceCatalogItem.input.catalogName },
						itemPath: { type: "string", description: docs.replaceCatalogItem.input.itemPath },
						oldContent: { type: "string", description: docs.replaceCatalogItem.input.oldContent },
						newContent: { type: "string", description: docs.replaceCatalogItem.input.newContent },
						replaceAll: { type: "boolean", description: docs.replaceCatalogItem.input.replaceAll },
					},
					required: ["catalogName", "oldContent", "newContent", "replaceAll"],
					additionalProperties: false,
				},
				async execute(context) {
					return runReplaceCatalogItem(context);
				},
			},
			{
				name: "save_chat_attachment",
				description: docs.saveChatAttachment.description,
				inputSchema: {
					type: "object",
					properties: {
						attachmentItemPath: {
							type: "string",
							description: docs.saveChatAttachment.input.attachmentItemPath,
						},
						catalogName: { type: "string", description: docs.saveChatAttachment.input.catalogName },
						targetItemPath: { type: "string", description: docs.saveChatAttachment.input.targetItemPath },
					},
					required: ["attachmentItemPath", "catalogName", "targetItemPath"],
					additionalProperties: false,
				},
				async execute(context) {
					return runSaveChatAttachment(context);
				},
			},
			{
				name: "get_files_navigation",
				description: docs.getFilesNavigation.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.getFilesNavigation.input.catalogName },
						dirPath: { type: "string", description: docs.getFilesNavigation.input.dirPath },
					},
					required: ["catalogName"],
					additionalProperties: false,
				},
				async execute(context) {
					return runGetFilesNavigation(context);
				},
			},
			{
				name: "search_files",
				description: docs.searchFiles.description,
				inputSchema: {
					type: "object",
					properties: {
						query: { type: "string", description: docs.searchFiles.input.query },
						catalogName: { type: "string", description: docs.searchFiles.input.catalogName },
						maxMatches: { type: "number", description: docs.searchFiles.input.maxMatches },
						regex: { type: "boolean", description: docs.searchFiles.input.regex },
						maxHits: { type: "number", description: docs.searchFiles.input.maxHits },
					},
					required: ["query", "catalogName"],
					additionalProperties: false,
				},
				async execute(context) {
					return runSearchFiles(context);
				},
			},
			{
				name: "read_file",
				description: docs.readFile.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.readFile.input.catalogName },
						filePath: { type: "string", description: docs.readFile.input.filePath },
						headingId: { type: "string", description: docs.readFile.input.headingId },
						fromLine: { type: "number", description: docs.readFile.input.fromLine },
						toLine: { type: "number", description: docs.readFile.input.toLine },
					},
					required: ["catalogName", "filePath"],
					additionalProperties: false,
				},
				async execute(context) {
					return runReadFile(context);
				},
			},
			{
				name: "git_inspect",
				description: docs.gitInspect.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.gitInspect.input.catalogName },
						action: {
							type: "string",
							enum: ["status", "log", "diff"],
							description: docs.gitInspect.input.action,
						},
						filePath: { type: "string", description: docs.gitInspect.input.filePath },
						limit: { type: "number", description: docs.gitInspect.input.limit },
						from: { type: "string", description: docs.gitInspect.input.from },
						to: { type: "string", description: docs.gitInspect.input.to },
					},
					required: ["catalogName", "action"],
					additionalProperties: false,
				},
				async execute(context) {
					return runGitInspect(context);
				},
			},
			{
				name: "git_discard",
				description: docs.gitDiscard.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.gitDiscard.input.catalogName },
						filePaths: {
							type: "array",
							items: { type: "string" },
							description: docs.gitDiscard.input.filePaths,
						},
					},
					required: ["catalogName"],
					additionalProperties: false,
				},
				async execute(context) {
					return runGitDiscard(context);
				},
			},
			{
				name: "git_branch",
				description: docs.gitBranch.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.gitBranch.input.catalogName },
						action: {
							type: "string",
							enum: ["branches", "checkout"],
							description: docs.gitBranch.input.action,
						},
						branch: { type: "string", description: docs.gitBranch.input.branch },
					},
					required: ["catalogName", "action"],
					additionalProperties: false,
				},
				async execute(context) {
					return runGitBranch(context);
				},
			},
			{
				name: "git_restore",
				description: docs.gitRestore.description,
				inputSchema: {
					type: "object",
					properties: {
						catalogName: { type: "string", description: docs.gitRestore.input.catalogName },
						from: { type: "string", description: docs.gitRestore.input.from },
						filePaths: {
							type: "array",
							items: { type: "string" },
							description: docs.gitRestore.input.filePaths,
						},
					},
					required: ["catalogName", "from"],
					additionalProperties: false,
				},
				async execute(context) {
					return runGitRestore(context);
				},
			},
			{
				name: "http_request",
				description: docs.httpRequest.description,
				inputSchema: {
					type: "object",
					properties: {
						url: { type: "string", description: docs.httpRequest.input.url },
						method: {
							type: "string",
							enum: HTTP_METHODS,
							description: docs.httpRequest.input.method,
						},
						headers: {
							type: "object",
							additionalProperties: { type: "string" },
							description: docs.httpRequest.input.headers,
						},
						body: { type: "string", description: docs.httpRequest.input.body },
						auth: { type: "object", description: docs.httpRequest.input.auth },
					},
					required: ["url"],
					additionalProperties: false,
				},
				async execute(context) {
					return runHttpRequest(context);
				},
			},
			{
				name: "mail_request",
				isAvailable: isTauri,
				description: docs.mailRequest.description,
				inputSchema: {
					type: "object",
					properties: {
						url: { type: "string", description: docs.mailRequest.input.url },
						command: { type: "string", description: docs.mailRequest.input.command },
						body: { type: "string", description: docs.mailRequest.input.body },
						auth: { type: "object", description: docs.mailRequest.input.auth },
						attachment: {
							type: "object",
							description: docs.mailRequest.input.attachment,
							properties: {
								uid: { type: "integer", minimum: 1 },
								section: { type: "string", description: "Номер MIME-части, например 2 или 1.2." },
								encoding: { type: "string", enum: MAIL_ATTACHMENT_ENCODINGS },
								filename: { type: "string" },
								mime: { type: "string" },
							},
							required: ["uid", "section", "encoding", "filename"],
							additionalProperties: false,
						},
					},
					required: ["url"],
					additionalProperties: false,
				},
				async execute(context) {
					return runMailRequest(context);
				},
			},
			{
				name: "transcribe_audio",
				description: docs.transcribeAudio.description,
				inputSchema: {
					type: "object",
					properties: {
						attachmentItemPath: {
							type: "string",
							description: docs.transcribeAudio.input.attachmentItemPath,
						},
						language: { type: "string", description: docs.transcribeAudio.input.language },
						diarize: { type: "boolean", description: docs.transcribeAudio.input.diarize },
						numSpeakers: {
							type: "integer",
							minimum: 1,
							description: docs.transcribeAudio.input.numSpeakers,
						},
					},
					required: ["attachmentItemPath"],
					additionalProperties: false,
				},
				async execute(context) {
					return runTranscribeAudio(context);
				},
			},
			{
				name: "recognize_image",
				readOnly: true,
				isAvailable: ({ endpoint }) => !!getImageRecognitionEndpoint(endpoint),
				description: readOnly ? docs.recognizeImage.readOnlyDescription : docs.recognizeImage.description,
				inputSchema: {
					type: "object",
					properties: {
						attachmentItemPaths: {
							type: "array",
							items: { type: "string" },
							description: readOnly
								? docs.recognizeImage.input.attachmentItemPathsReadOnly
								: docs.recognizeImage.input.attachmentItemPaths,
						},
						prompt: { type: "string", description: docs.recognizeImage.input.prompt },
						...(readOnly
							? {}
							: {
									pages: {
										type: "array",
										items: { type: "integer", minimum: 1 },
										description: docs.recognizeImage.input.pages,
									},
								}),
						mode: {
							type: "string",
							enum: ["embedded-images", "visual-fallback"],
							description: docs.recognizeImage.input.mode,
						},
					},
					required: ["attachmentItemPaths", "prompt"],
					additionalProperties: false,
				},
				async execute(context) {
					return runRecognizeImage(context);
				},
			},
			{
				name: "compact_context",
				readOnly: true,
				description: docs.compactContext.description,
				inputSchema: { type: "object", properties: {}, additionalProperties: false },
				async execute(context) {
					return runCompactContext(context);
				},
			},
			{
				name: "search_web",
				isAvailable: (availability) => isBrowserAvailable(availability) && !!agentBrowserConfig.provider.trim(),
				description: docs.searchWeb.description,
				inputSchema: {
					type: "object",
					properties: {
						query: { type: "string", description: docs.searchWeb.input.query },
						limit: { type: "number", description: docs.searchWeb.input.limit },
					},
					required: ["query"],
					additionalProperties: false,
				},
				async execute(context) {
					return runSearchWeb(context);
				},
			},
		];
	}
}
