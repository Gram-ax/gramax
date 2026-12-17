import assert from "assert";
import type { AgentDraftSnapshot } from "../components/types/chat";
import { agentLlmConfig } from "../llm/agentLlmConfig";
import { AgentFileHandler } from "../mcp/parser/agentFileHandler";
import type { DocumentRevisionStore } from "../mcp/utils/documentRevision";
import { agentConfig } from "./agentConfig";
import type { AgentFileStore } from "./agentFileStore";
import type { AgentEvent } from "./events";
import { AgentSession } from "./session";

const EPHEMERAL_SESSION_ID = /^session-[0-9a-f-]{36}$/;

export type ClientSessionSnapshot = { id: string; title: string; events: AgentEvent[] };

const isClientEvent = (event: unknown): event is AgentEvent => {
	if (!event || typeof event !== "object") return false;
	const { type, turnId, ts } = event as Record<string, unknown>;
	return typeof type === "string" && typeof turnId === "string" && typeof ts === "number";
};

export const parseClientSessionSnapshot = (id: string, raw: unknown): ClientSessionSnapshot | undefined => {
	const snapshot = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
	if (!Array.isArray(snapshot?.events)) return undefined;
	const events = snapshot.events.filter(isClientEvent);
	const maxChars = agentLlmConfig.contextWindowTokens * agentConfig.charsPerTokenEstimate;
	assert(JSON.stringify(events).length <= maxChars, "agent/message/send: client_session_too_large");
	return { id, title: String(snapshot.title ?? ""), events };
};

export class AgentSessionStore {
	private readonly _sessions = new Map<string, AgentSession>();

	constructor(
		private readonly _fileStore: AgentFileStore,
		private readonly _persistent: boolean,
	) {}

	private _getSessionFilePath(id: string): string {
		return `sessions/${id}/session.json`;
	}

	private _getDraftFilePath(id: string): string {
		return `sessions/${id}/draft.json`;
	}

	private _getLastActivityTs(session: Pick<AgentSession, "events">): number {
		let maxTs = Number.NEGATIVE_INFINITY;
		for (const event of session.events) {
			if (typeof event.ts === "number" && Number.isFinite(event.ts)) {
				maxTs = Math.max(maxTs, event.ts);
			}
		}
		return maxTs;
	}

	private async _applySessionsLimit(activeSessionId?: string | null): Promise<void> {
		const limit = this._persistent ? agentConfig.maxStoredSessions : agentConfig.maxEphemeralSessions;
		const all = Array.from(this._sessions.values());
		if (limit == null || all.length <= limit) return;

		const keepIds = new Set(
			[...all]
				.sort((a, b) => this._getLastActivityTs(a) - this._getLastActivityTs(b))
				.slice(-limit)
				.map((session) => session.id),
		);

		if (activeSessionId && this._sessions.has(activeSessionId)) {
			keepIds.add(activeSessionId);
		}

		for (const session of all) {
			if (keepIds.has(session.id) || session.processing) continue;
			await this.delete(session.id);
		}
	}

	private async _save(id: string): Promise<void> {
		const session = this._sessions.get(id);
		if (!session || !this._persistent) return;
		await this._fileStore.writeJsonFile(this._getSessionFilePath(id), session.toSnapshot());
	}

	async saveDraft(id: string, draft: AgentDraftSnapshot): Promise<void> {
		if (!this._persistent) return;
		const empty =
			!draft.text.trim() && !draft.selectedSkillName && !draft.attachments?.length && !draft.quote?.text?.trim();
		if (empty) {
			await this._fileStore.deletePath(this._getDraftFilePath(id));
			return;
		}
		await this._fileStore.writeJsonFile(this._getDraftFilePath(id), draft);
	}

	async loadDraft(id: string): Promise<AgentDraftSnapshot | null> {
		if (!this._persistent) return null;
		const draft = await this._fileStore.readJsonFile<AgentDraftSnapshot | null>(this._getDraftFilePath(id), null);
		const attachments = draft?.attachments ?? [];
		const uploaded = attachments.filter((attachment) => !("content" in attachment));
		if (uploaded.length === attachments.length) return draft;

		const migrated = { ...draft, attachments: uploaded };
		await this._fileStore.writeJsonFile(this._getDraftFilePath(id), migrated);
		return migrated;
	}

	async clearDraft(id: string): Promise<void> {
		const draft = await this.loadDraft(id);
		await this.saveDraft(id, {
			text: "",
			selectedSkillName: draft?.selectedSkillName ?? null,
			selectedSkillWorkspaceId: draft?.selectedSkillWorkspaceId,
			updatedAt: Date.now(),
		});
	}

	async load(activeSessionId?: string | null): Promise<void> {
		const sessionIds = await this._fileStore.listDir("sessions");
		for (const session of this._sessions.values()) {
			await this.cancel(session.id);
		}
		this._sessions.clear();
		const interruptedIds: string[] = [];
		for (const id of sessionIds) {
			const item = await this._fileStore.readJsonFile<ReturnType<AgentSession["toSnapshot"]> | null>(
				this._getSessionFilePath(id),
				null,
			);
			if (!item?.id) continue;
			const session = AgentSession.fromSnapshot(item);
			if (session.closeInterruptedTurn()) interruptedIds.push(session.id);
			this._sessions.set(session.id, session);
		}
		await this._applySessionsLimit(activeSessionId);
		for (const id of interruptedIds) {
			if (this._sessions.has(id)) await this._save(id);
		}
	}

	async create(): Promise<AgentSession> {
		let id: string;
		if (this._persistent) {
			let timestamp = Date.now();
			do {
				id = `session-${new Date(timestamp++).toISOString().replace(/[-T:]/g, ".")}`;
			} while (this._sessions.has(id));
		} else {
			id = `session-${crypto.randomUUID()}`;
		}
		const session = new AgentSession(id, "");
		this._sessions.set(id, session);
		await this._save(id);
		if (!this._persistent) await this._applySessionsLimit(id);
		return session;
	}

	async restoreFromClient({ id, title, events }: ClientSessionSnapshot): Promise<AgentSession | undefined> {
		if (this._persistent || !EPHEMERAL_SESSION_ID.test(id)) return undefined;
		const session = new AgentSession(id, title);
		session.events = AgentFileHandler.adoptLegacyAttachments(events);
		this._sessions.set(id, session);
		await this._applySessionsLimit(id);
		return session;
	}

	resolveBrowserAllowed(session: AgentSession): boolean {
		return session.browserAllowed ?? this._lastToggledSession()?.browserAllowed ?? false;
	}

	async setBrowserAllowed(id: string, allowed: boolean): Promise<void> {
		const session = this._sessions.get(id);
		assert(session, "agent/browser/setBrowserAllowed: session_not_found");
		session.browserAllowed = allowed;
		session.browserAllowedChangedAt = Date.now();
		await this._save(id);
	}

	private _lastToggledSession(): AgentSession | undefined {
		let latest: AgentSession | undefined;
		let latestAt = Number.NEGATIVE_INFINITY;
		for (const session of this._sessions.values()) {
			const changedAt = session.browserAllowedChangedAt;
			if (changedAt === null || changedAt <= latestAt) continue;
			latest = session;
			latestAt = changedAt;
		}
		return latest;
	}

	get(id: string): AgentSession | undefined {
		return this._sessions.get(id);
	}

	async getOrRestore(id: string, clientSession?: ClientSessionSnapshot): Promise<AgentSession | undefined> {
		return this._sessions.get(id) ?? (clientSession ? await this.restoreFromClient(clientSession) : undefined);
	}

	fileHandles(id: string | undefined): AgentFileHandler | undefined {
		return id ? this._sessions.get(id)?.fileHandles : undefined;
	}

	documentRevisions(id: string | undefined): DocumentRevisionStore | undefined {
		return id ? this._sessions.get(id)?.documentRevisions : undefined;
	}

	async list(): Promise<ReturnType<AgentSession["toSnapshot"]>[]> {
		return Array.from(this._sessions.values()).map((session) => session.toSnapshot());
	}

	async cancel(id: string): Promise<boolean> {
		const session = this._sessions.get(id);
		if (!session) return false;
		const controller = session.activeRunController;
		if (controller) {
			controller.abort("cancelled_by_user");
			return true;
		}
		if (!session.closeInterruptedTurn()) return false;
		await this._save(id);
		return true;
	}

	async rename(id: string, title: string): Promise<boolean> {
		const session = this._sessions.get(id);
		if (!session) return false;
		if (!title.trim()) return true;
		session.title = title;
		session.titleManuallySet = true;
		await this._save(id);
		return true;
	}

	async update(id: string): Promise<void> {
		await this._save(id);
	}

	async delete(id: string): Promise<boolean> {
		const cancelled = await this.cancel(id);
		this._sessions.delete(id);
		if (this._persistent) await this._fileStore.deletePath(`sessions/${id}`);
		return cancelled;
	}
}
