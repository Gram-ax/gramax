import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { agentConfig } from "@ext/agent/core/agentConfig";
import { getAgentMode } from "@ext/agent/core/agentMode";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import type { AgentQuote } from "@ext/agent/core/events";
import { type ClientSessionSnapshot, parseClientSessionSnapshot } from "@ext/agent/core/sessionStore";
import { type AgentLlmEndpoint, parseAgentLlmEndpoint } from "@ext/agent/llm";
import assert from "assert";
import { Command } from "../../../types/Command";

const messageSend: Command<
	{
		ctx: Context;
		sessionId: string;
		text: string;
		endpoint: AgentLlmEndpoint;
		attachments: StoredAttachment[];
		quote?: AgentQuote;
		openCatalogName?: string;
		openItemPath?: string;
		useSkill?: string;
		useSkillWorkspaceId?: string;
		clientSession?: ClientSessionSnapshot;
	},
	{ sessionId: string; error?: "session_not_found" }
> = Command.create({
	path: "agent/message/send",

	kind: ResponseKind.json,

	async do({
		ctx,
		sessionId,
		text,
		endpoint,
		attachments,
		quote,
		openCatalogName,
		openItemPath,
		useSkill,
		useSkillWorkspaceId,
		clientSession,
	}) {
		const session = await this._app.agentManager.sessions.getOrRestore(sessionId, clientSession);
		if (!session) return { sessionId, error: "session_not_found" };

		const trimmed = text.trim();
		assert(trimmed, "agent/message/send: empty_message");
		assert(getAgentMode() === "full" || attachments.length === 0, "agent/message/send: attachments_not_allowed");
		const uploadedAttachments = await attachments.mapAsync((attachment) =>
			this._app.agentManager.attachments.resolveUploaded(sessionId, attachment),
		);

		const llmClient = await this._app.agentManager.prepareSessionLlmClient(session, endpoint);

		const persistedAttachments = uploadedAttachments.map((stored) => session.fileHandles.attach(stored));

		await session.enqueueUserMessage(
			trimmed,
			persistedAttachments,
			llmClient,
			this._app,
			ctx,
			this._commands,
			openCatalogName,
			openItemPath,
			useSkill,
			quote,
			useSkillWorkspaceId,
		);

		await this._app.agentManager.sessions.clearDraft(sessionId).catch(() => {});

		return { sessionId };
	},

	params(ctx, _q, body) {
		const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
		const q = b.quote && typeof b.quote === "object" ? (b.quote as Record<string, unknown>) : null;
		const quote: AgentQuote | undefined = q?.text
			? {
					text: String(q.text).slice(0, agentConfig.readMaxChars),
					catalogName: q.catalogName ? String(q.catalogName) : undefined,
					itemPath: q.itemPath ? String(q.itemPath) : undefined,
				}
			: undefined;
		const sessionId = String(b.sessionId ?? "");
		return {
			ctx,
			sessionId,
			clientSession: parseClientSessionSnapshot(sessionId, b.clientSession),
			text: String(b.text ?? ""),
			endpoint: parseAgentLlmEndpoint(b.endpoint),
			attachments: Array.isArray(b.attachments) ? (b.attachments as StoredAttachment[]) : [],
			quote,
			openCatalogName: b.openCatalogName ? String(b.openCatalogName) : undefined,
			openItemPath: b.openItemPath ? String(b.openItemPath) : undefined,
			useSkill: b.useSkill ? String(b.useSkill) : undefined,
			useSkillWorkspaceId: b.useSkillWorkspaceId ? String(b.useSkillWorkspaceId) : undefined,
		};
	},
});

export default messageSend;
