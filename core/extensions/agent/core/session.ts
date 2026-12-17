import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { span, traced } from "@ext/loggers/opentelemetry";
import type { AgentBrowserSessionMeta } from "../browser/browserHost";
import { agentLlmConfig } from "../llm";
import type { AgentLlmClient } from "../llm/agentLlmClient";
import type { SelectedModel } from "../llm/agentLlmModel";
import { AgentFileHandler } from "../mcp/parser/agentFileHandler";
import { DocumentRevisionStore } from "../mcp/utils/documentRevision";
import { getCatalogSwitchDescription, getCurrentContextDescription } from "../prompts";
import { AGENT_PROMPT_MAP } from "../prompts/agentPromptMap";
import { agentConfig } from "./agentConfig";
import { AgentErrorType, AgentWarningType, isAgentError } from "./agentError";
import type { AgentAttachment, StoredAttachment } from "./attachmentStore";
import { ContextCompactor } from "./compaction";
import { type AgentEvent, type AgentQuote, type AgentTurnStatus, findLastSeenCatalog } from "./events";
import { runAgentTurn } from "./loop";

export type AgentUsage = {
	totalUsage: number;
	lastTurnUsage: number;
	cacheHitTokens: number;
	cacheMissTokens: number;
	contextTokensUsed: number;
	contextWindowTokens: number;
	contextUsagePercent: number;
};

export type AgentSessionError = Pick<
	Extract<AgentEvent, { type: "error" }>,
	"ts" | "turnId" | "errorType" | "message"
> & {
	status?: number;
};

export type AgentUserMessageInput = {
	text: string;
	attachments: AgentAttachment[];
	quote?: AgentQuote;
	useSkill?: string;
	useSkillWorkspaceId?: string;
	openCatalogName?: string;
	openItemPath?: string;
	llmClient: AgentLlmClient;
	ctx: Context;
	commands: CommandTree;
};

export type QueuedAgentMessage = AgentUserMessageInput & {
	id: string;
	pushed: boolean;
	ts: number;
};

export type RestoredAgentMessage = Pick<QueuedAgentMessage, "text" | "quote" | "useSkill" | "useSkillWorkspaceId"> & {
	attachments: StoredAttachment[];
};

export type QueuedAgentMessageView = Pick<
	QueuedAgentMessage,
	"id" | "text" | "attachments" | "quote" | "pushed" | "ts"
>;

export class AgentSession {
	readonly id: string;
	title: string;
	titleManuallySet = false;
	openCatalogName: string | null = null;
	openItemPath: string | null = null;
	lastUsedModel: SelectedModel | null = null;
	browserAllowed: boolean | null = null;
	browserAllowedChangedAt: number | null = null;
	cancelled = false;
	runChain: Promise<void> = Promise.resolve();
	activeRunController: AbortController | null = null;
	processing = false;
	lastError: string | null = null;
	errors: AgentSessionError[] = [];
	catalogMutated = false;
	events: AgentEvent[] = [];
	queue: QueuedAgentMessage[] = [];
	browser: AgentBrowserSessionMeta = {
		active: false,
		visible: false,
	};
	private _fileHandles: AgentFileHandler | null = null;
	private _documentRevisions: DocumentRevisionStore | null = null;
	usage: AgentUsage = {
		totalUsage: 0,
		lastTurnUsage: 0,
		cacheHitTokens: 0,
		cacheMissTokens: 0,
		contextTokensUsed: 0,
		contextWindowTokens: 0,
		contextUsagePercent: 0,
	};

	constructor(id: string, title: string) {
		this.id = id;
		this.title = title;
	}

	toSnapshot() {
		const { runChain, activeRunController, browser, _fileHandles, _documentRevisions, errors, queue, ...snapshot } =
			this;
		return snapshot;
	}

	get fileHandles(): AgentFileHandler {
		this._fileHandles ??= AgentFileHandler.fromEvents(this.events);
		return this._fileHandles;
	}

	get documentRevisions(): DocumentRevisionStore {
		this._documentRevisions ??= new DocumentRevisionStore();
		return this._documentRevisions;
	}

	static fromSnapshot(snapshot: ReturnType<AgentSession["toSnapshot"]>): AgentSession {
		return Object.assign(new AgentSession(snapshot.id, snapshot.title), snapshot, {
			events: AgentFileHandler.adoptLegacyAttachments(AgentSession._backfillLegacySystemOrigin(snapshot.events)),
		});
	}

	// Совместимость со снапшотами, записанными до появления AgentEvent.origin (MP-16309). Удалить, когда старые сессии протухнут.
	private static _backfillLegacySystemOrigin(events: AgentEvent[]): AgentEvent[] {
		return events.map((event) =>
			event.type === "tool_call_requested" && !event.origin && ContextCompactor.isSystemCall(event)
				? { ...event, origin: "system" }
				: event,
		);
	}

	closeInterruptedTurn(): boolean {
		if (!this.processing) return false;
		this.processing = false;
		this.activeRunController = null;
		const last = this.events.at(-1);
		if (last && last.type !== "turn_finished") {
			this.events.push({
				type: "turn_finished",
				turnId: last.turnId,
				ts: Date.now(),
				status: "cancelled",
			});
		}
		return true;
	}

	updateUsage(
		prompt_tokens_usage: number,
		total_tokens_usage: number,
		cache_hit_tokens_usage: number,
		cache_miss_tokens_usage: number,
		contextWindowTokens: number,
	): void {
		this.usage.totalUsage += total_tokens_usage;
		this.usage.lastTurnUsage += total_tokens_usage;
		this.usage.cacheHitTokens += cache_hit_tokens_usage;
		this.usage.cacheMissTokens += cache_miss_tokens_usage;

		this.usage.contextWindowTokens = contextWindowTokens;
		if (prompt_tokens_usage > 0) {
			this.usage.contextTokensUsed = prompt_tokens_usage;
			if (contextWindowTokens > 0) {
				const percent = (prompt_tokens_usage / contextWindowTokens) * 100;
				this.usage.contextUsagePercent = Math.max(0, Math.min(100, percent));
			}
		}
	}

	updateUsageAfterTurn(turnId: string, status: AgentTurnStatus): void {
		if (status !== "completed") return;
		const clearedTokens = ContextCompactor.clearedContextTokens(this.events, turnId);
		if (clearedTokens <= 0) return;
		this.usage.contextTokensUsed = Math.max(0, this.usage.contextTokensUsed - clearedTokens);
		const { contextTokensUsed, contextWindowTokens } = this.usage;
		if (contextWindowTokens > 0) {
			const percent = (contextTokensUsed / contextWindowTokens) * 100;
			this.usage.contextUsagePercent = Math.max(0, Math.min(100, percent));
		}
	}

	lastAssistantReply(): string {
		if (!this.events.length) return "";
		for (let i = this.events.length - 1; i >= 0; i--) {
			const e = this.events[i];
			if (e.type === "assistant_message") return e.content;
		}
		return "";
	}

	isAttachmentSent(storagePath: string): boolean {
		return this.events.some(
			(event) =>
				event.type === "user_message" &&
				event.attachments?.some((attachment) => attachment.storagePath === storagePath),
		);
	}

	async submitUserMessage(
		input: AgentUserMessageInput,
		app: Application,
		steer = false,
	): Promise<{ queued: boolean }> {
		if (!this.processing) {
			await this._startTurn(input, AgentSession._newTurnId(), app);
			return { queued: false };
		}
		const message: QueuedAgentMessage = {
			...input,
			id: `queued-${globalThis.crypto.randomUUID()}`,
			pushed: steer,
			ts: Date.now(),
		};
		this._logQueue("add", message.id, () => {
			if (steer) this._insertPushedMessage(message);
			else this.queue.push(message);
		});
		return { queued: true };
	}

	takeQueue(): QueuedAgentMessage[] {
		const taken = this.queue;
		this.queue = [];
		return taken;
	}

	removeQueued(id: string): QueuedAgentMessage | undefined {
		const message = this.queue.find((queued) => queued.id === id);
		if (!message) return undefined;
		this._logQueue("remove", id, () => {
			this.queue = this.queue.filter((queued) => queued !== message);
		});
		return message;
	}

	async moveQueued<T>(
		id: string,
		app: Application,
		submit: (message: QueuedAgentMessage) => Promise<T>,
	): Promise<T | undefined> {
		const index = this.queue.findIndex((message) => message.id === id);
		const message = this.removeQueued(id);
		if (!message) return undefined;

		let submitted = false;
		try {
			const result = await submit(message);
			submitted = true;
			return result;
		} finally {
			if (!submitted) {
				this._logQueue("add", id, () => {
					const pushedCount = this.queue.filter((queued) => queued.pushed).length;
					this.queue.splice(
						message.pushed ? Math.min(index, pushedCount) : Math.max(index, pushedCount),
						0,
						message,
					);
				});
				this._startNextQueued(app);
			}
		}
	}

	pushQueued(id: string): boolean {
		const index = this.queue.findIndex((queued) => queued.id === id);
		if (index === -1) return false;
		const message = this.queue[index];
		if (message.pushed) return true;
		this._logQueue("push", id, () => {
			this.queue.splice(index, 1);
			message.pushed = true;
			this._insertPushedMessage(message);
		});
		return true;
	}

	private _insertPushedMessage(message: QueuedAgentMessage): void {
		const firstRegular = this.queue.findIndex((queued) => !queued.pushed);
		this.queue.splice(firstRegular === -1 ? this.queue.length : firstRegular, 0, message);
	}

	private _logQueue(event: "add" | "push" | "remove" | "dequeue", messageId: string, mutate: () => void): void {
		traced("agent-message-queue", () => {
			mutate();
			span()?.addEvent(event, { sessionId: this.id, messageId, queueLength: this.queue.length });
		});
	}

	private static _newTurnId(): string {
		return `turn-${globalThis.crypto.randomUUID()}`;
	}

	private async _startTurn(input: AgentUserMessageInput, turnId: string, app: Application): Promise<void> {
		this.processing = true;
		const runAbort = new AbortController();
		this.activeRunController = runAbort;
		const isFirstUserMessage = !this.events.some((event) => event.type === "user_message");
		let userEvent: Extract<AgentEvent, { type: "user_message" }>;
		try {
			userEvent = await this._buildUserEvent(input, turnId, app);
		} catch (err) {
			this.processing = false;
			this.activeRunController = null;
			throw err;
		}
		const titleSource =
			userEvent.content || input.attachments.map((attachment) => attachment.originalFilename).join(", ");
		if (isFirstUserMessage) this.title = titleSource;
		this.events.push(userEvent);
		await this._enqueueTurn(turnId, input.llmClient, app, input.ctx, input.commands, runAbort);
		if (isFirstUserMessage) {
			void this._generateAutoTitle(turnId, titleSource, input.llmClient, app);
		}
	}

	private async _buildUserEvent(
		input: AgentUserMessageInput,
		turnId: string,
		app: Application,
	): Promise<Extract<AgentEvent, { type: "user_message" }>> {
		const {
			text,
			attachments,
			quote,
			useSkill,
			useSkillWorkspaceId,
			openCatalogName,
			openItemPath,
			ctx,
			commands,
		} = input;
		const contextDescription = await getCurrentContextDescription(app, ctx, {
			openCatalogName,
			openItemPath,
			quote,
		});
		const catalogSwitchDescription = await this._describeCatalogSwitch(app, ctx, commands, openCatalogName);
		this.openCatalogName = openCatalogName ?? null;
		this.openItemPath = openItemPath ?? null;
		this.browserAllowed = app.agentManager.sessions.resolveBrowserAllowed(this);
		return {
			type: "user_message",
			turnId,
			ts: Date.now(),
			content: text.trim(),
			browserAllowed: this.browserAllowed,
			attachments,
			quote,
			useSkill,
			useSkillWorkspaceId,
			openCatalogName,
			openItemPath,
			contextDescription,
			...(catalogSwitchDescription ? { catalogSwitchDescription } : {}),
		};
	}

	async retryLastTurn(
		llmClient: AgentLlmClient,
		app: Application,
		ctx: Context,
		commands: CommandTree,
	): Promise<void> {
		const lastTurn = this.events.findLast(
			(event): event is Extract<AgentEvent, { type: "turn_finished" }> => event.type === "turn_finished",
		);
		if (this.processing || lastTurn?.status !== "failed") return;
		const turnId = AgentSession._newTurnId();
		this.events.push({ type: "turn_retried", turnId, ts: Date.now() });
		await this._enqueueTurn(turnId, llmClient, app, ctx, commands);
	}

	private async _enqueueTurn(
		turnId: string,
		llmClient: AgentLlmClient,
		app: Application,
		ctx: Context,
		commands: CommandTree,
		runAbort = new AbortController(),
	): Promise<void> {
		this.processing = true;
		this.activeRunController = runAbort;
		try {
			await app.agentManager.sessions.update(this.id);
		} catch (error) {
			this.processing = false;
			this.activeRunController = null;
			throw error;
		}

		this.runChain = this.runChain
			.then(() => this._runOneTurn(turnId, llmClient, app, ctx, commands, runAbort))
			.catch((err) => {
				if (this.activeRunController === runAbort) {
					this.activeRunController = null;
					this.processing = false;
				}
				this.lastError = this._recordError(turnId, err).message;
			});
	}

	private async _takePushedMessages(turnId: string, app: Application): Promise<AgentEvent[]> {
		const pushed = this.queue.filter((message) => message.pushed);
		if (!pushed.length) return [];
		this._logQueue("dequeue", pushed.map((message) => message.id).join(","), () => {
			this.queue = this.queue.filter((message) => !message.pushed);
		});
		const events: AgentEvent[] = [];
		for (const message of pushed) {
			events.push(await this._buildUserEvent(message, turnId, app));
		}
		return events;
	}

	private _startNextQueued(app: Application): void {
		const next = this.queue[0];
		if (!next || this.processing) return;
		this._logQueue("dequeue", next.id, () => this.queue.shift());
		const turnId = AgentSession._newTurnId();
		this._startTurn(next, turnId, app).catch((err) => {
			this.processing = false;
			this.activeRunController = null;
			this.lastError = this._recordError(turnId, err).message;
			this._startNextQueued(app);
		});
	}

	private async _describeCatalogSwitch(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		openCatalogName: string | undefined,
	): Promise<string> {
		const lastSeen = findLastSeenCatalog(this.events);
		if (!lastSeen || lastSeen.catalogName === openCatalogName) return "";
		return getCatalogSwitchDescription(app, ctx, commands, openCatalogName);
	}

	private async _generateAutoTitle(
		turnId: string,
		userMessage: string,
		llmClient: AgentLlmClient,
		app: Application,
	): Promise<void> {
		const content = userMessage.trim();
		if (!content || this.titleManuallySet) return;
		const requestBody = llmClient.mapper.buildSimpleRequestBody(
			llmClient.adapter,
			AGENT_PROMPT_MAP.titleRequestSystemPrompt,
			content,
		);
		try {
			const completion = await llmClient.chat.streamIteration(
				llmClient.adapter,
				requestBody,
				() => {},
				undefined,
			);
			const title = completion.content?.trim();
			if (!title || this.titleManuallySet) return;
			this.title = title;
			await app.agentManager.sessions.update(this.id);
		} catch (err) {
			this._recordError(turnId, err);
		}
	}

	private _recordError(turnId: string, err: unknown): AgentSessionError {
		const error = {
			ts: Date.now(),
			turnId,
			errorType: isAgentError(err) ? err.errorType : AgentErrorType.Unexpected,
			message: err instanceof Error ? err.message : String(err),
			status: isAgentError(err) ? err.status : undefined,
		};
		this._addError(error);
		return error;
	}

	private _addError(error: AgentSessionError): void {
		this.errors.push(error);
		if (this.errors.length > agentConfig.maxSessionErrors) this.errors.shift();
	}

	private async _runOneTurn(
		turnId: string,
		llmClient: AgentLlmClient,
		app: Application,
		ctx: Context,
		commands: CommandTree,
		runAbort: AbortController,
	): Promise<void> {
		this.processing = true;
		this.lastError = null;
		this.usage.lastTurnUsage = 0;
		const contextWindowTokens = agentLlmConfig.contextWindowTokens;
		this.activeRunController = runAbort;

		try {
			await runAgentTurn({
				turnId,
				sessionId: this.id,
				app,
				ctx,
				commands,
				llmClient,
				events: this.events,
				takePushedMessages: () => this._takePushedMessages(turnId, app),
				callbacks: {
					onEvent: (e) => {
						this.events.push(e);
						if (e.type === "error") {
							this.lastError = e.message;
							this._addError({ ts: e.ts, turnId, errorType: e.errorType, message: e.message });
						}
						if (e.type === "tool_result" && e.catalogMutated) {
							this.catalogMutated = true;
						}
					},
				},
				onLlmUsage: (usage) => {
					this.updateUsage(
						usage.prompt_tokens,
						usage.total_tokens,
						usage.prompt_cache_hit_tokens,
						usage.prompt_cache_miss_tokens,
						contextWindowTokens,
					);
					if (usage.prompt_cache_hit_tokens === 0) {
						this.events.push({
							type: "warning",
							turnId,
							ts: Date.now(),
							message: "Zero cache hits in agent context",
							warningType: AgentWarningType.CacheHitZero,
						});
					}
				},
				signal: runAbort.signal,
			});
		} catch (err) {
			if (!runAbort.signal.aborted) {
				const { ts, message, errorType } = this._recordError(turnId, err);
				this.lastError = message;
				this.events.push({ type: "error", turnId, ts, message, errorType });
			}
		} finally {
			const status = runAbort.signal.aborted ? "cancelled" : this.lastError ? "failed" : "completed";
			this.events.push({
				type: "turn_finished",
				turnId,
				ts: Date.now(),
				status,
			});
			this.updateUsageAfterTurn(turnId, status);
			try {
				const meta = await app.agentManager.browserHost.getSessionMeta(this.id);
				if (meta.active) {
					await app.agentManager.browserHost.teardown(this.id);
					this.browser = { active: false, visible: false };
				}

				if (!runAbort.signal.aborted && this.queue.length) {
					await app.agentManager.sessions.update(this.id);
				}
			} finally {
				this.activeRunController = null;
				this.processing = false;
				if (!runAbort.signal.aborted) this._startNextQueued(app);
			}

			if (!this.processing) await app.agentManager.sessions.update(this.id);
		}
	}
}
