import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { AgentBrowserSessionMeta } from "../browser/browserHost";
import { agentLlmConfig } from "../llm";
import type { AgentLlmClient } from "../llm/agentLlmClient";
import type { SelectedModel } from "../llm/agentLlmModel";
import { AgentFileHandler } from "../mcp/parser/agentFileHandler";
import { getCurrentContextDescription } from "../prompts";
import { AGENT_PROMPT_MAP } from "../prompts/agentPromptMap";
import { agentConfig } from "./agentConfig";
import { AgentErrorType, AgentWarningType, isAgentError } from "./agentError";
import type { AgentAttachment } from "./attachmentStore";
import { ContextCompactor } from "./compaction";
import type { AgentEvent, AgentQuote, AgentTurnStatus } from "./events";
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
	browser: AgentBrowserSessionMeta = {
		active: false,
		visible: false,
	};
	private _fileHandles: AgentFileHandler | null = null;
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
		const { runChain, activeRunController, browser, _fileHandles, errors, ...snapshot } = this;
		return snapshot;
	}

	get fileHandles(): AgentFileHandler {
		this._fileHandles ??= AgentFileHandler.fromEvents(this.events);
		return this._fileHandles;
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

	async enqueueUserMessage(
		userText: string,
		attachments: AgentAttachment[],
		llmClient: AgentLlmClient,
		app: Application,
		ctx: Context,
		commands: CommandTree,
		openCatalogName?: string,
		openItemPath?: string,
		useSkill?: string,
		quote?: AgentQuote,
		useSkillWorkspaceId?: string,
	): Promise<void> {
		const content = userText.trim();
		const contextDescription = await getCurrentContextDescription(app, ctx, {
			openCatalogName,
			openItemPath,
			quote,
		});
		const isFirstUserMessage = !this.events.some((event) => event.type === "user_message");
		if (isFirstUserMessage) {
			this.title = content;
		}
		const turnId = `turn-${globalThis.crypto.randomUUID()}`;
		this.openCatalogName = openCatalogName ?? null;
		this.openItemPath = openItemPath ?? null;
		this.browserAllowed = app.agentManager.sessions.resolveBrowserAllowed(this);
		const userEvent: AgentEvent = {
			type: "user_message",
			turnId,
			ts: Date.now(),
			content,
			browserAllowed: this.browserAllowed,
			attachments,
			quote: quote,
			useSkill,
			useSkillWorkspaceId,
			openCatalogName,
			openItemPath,
			contextDescription,
		};
		this.events.push(userEvent);
		await this._enqueueTurn(turnId, llmClient, app, ctx, commands);
		if (isFirstUserMessage) {
			void this._generateAutoTitle(turnId, content, llmClient, app);
		}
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
		const turnId = `turn-${globalThis.crypto.randomUUID()}`;
		this.events.push({ type: "turn_retried", turnId, ts: Date.now() });
		await this._enqueueTurn(turnId, llmClient, app, ctx, commands);
	}

	private async _enqueueTurn(
		turnId: string,
		llmClient: AgentLlmClient,
		app: Application,
		ctx: Context,
		commands: CommandTree,
	): Promise<void> {
		this.processing = true;
		await app.agentManager.sessions.update(this.id);

		this.runChain = this.runChain
			.then(() => this._runOneTurn(turnId, llmClient, app, ctx, commands))
			.catch((err) => {
				this.processing = false;
				this.lastError = this._recordError(turnId, err).message;
			});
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
	): Promise<void> {
		this.processing = true;
		this.lastError = null;
		this.usage.lastTurnUsage = 0;
		const contextWindowTokens = agentLlmConfig.contextWindowTokens;
		const runAbort = new AbortController();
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
			if (this.activeRunController === runAbort) {
				this.activeRunController = null;
			}
			this.processing = false;

			const meta = await app.agentManager.browserHost.getSessionMeta(this.id);
			if (meta.active) {
				await app.agentManager.browserHost.teardown(this.id);
				this.browser = { active: false, visible: false };
			}

			await app.agentManager.sessions.update(this.id);
		}
	}
}
