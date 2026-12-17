import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { agentConfig } from "@ext/agent/core/agentConfig";
import { getAgentMode } from "@ext/agent/core/agentMode";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import type { AgentQuote } from "@ext/agent/core/events";
import type { AgentSession } from "@ext/agent/core/session";
import { type ClientSessionSnapshot, parseClientSessionSnapshot } from "@ext/agent/core/sessionStore";
import { type AgentLlmEndpoint, parseAgentLlmEndpoint } from "@ext/agent/llm";
import assert from "assert";
import { Command } from "../../../types/Command";

const messageSend: Command<
	{
		ctx: Context;
		sessionId: string;
		text: string;
		steer?: boolean;
		endpoint: AgentLlmEndpoint;
		attachments: StoredAttachment[];
		quote?: AgentQuote;
		openCatalogName?: string;
		openItemPath?: string;
		useSkill?: string;
		useSkillWorkspaceId?: string;
		clientSession?: ClientSessionSnapshot;
		queuedMessageId?: string;
	},
	{
		sessionId: string;
		queued?: true;
		error?: "session_not_found";
		movedSession?: ReturnType<AgentSession["toSnapshot"]>;
	}
> = Command.create({
	path: "agent/message/send",

	kind: ResponseKind.json,

	async do({
		ctx,
		sessionId,
		text,
		steer,
		endpoint,
		attachments,
		quote,
		openCatalogName,
		openItemPath,
		useSkill,
		useSkillWorkspaceId,
		clientSession,
		queuedMessageId,
	}) {
		const { sessions, attachments: attachmentStore } = this._app.agentManager;
		if (queuedMessageId) {
			const source = sessions.get(sessionId);
			const target = await source?.moveQueued(queuedMessageId, this._app, async (message) => {
				assert(getAgentMode() === "full" || message.attachments.length === 0, "attachments_not_allowed");
				const session = await sessions.create();
				let sent = false;
				try {
					const uploaded = await Promise.all(
						message.attachments.map(async (attachment) => {
							const file = await attachmentStore.read(sessionId, attachment.storagePath);
							assert(file, `Attachment not found: ${attachment.originalFilename}`);
							return { attachment, bytes: file.bytes };
						}),
					);
					const copied = await attachmentStore.put(
						session.id,
						uploaded.map(({ attachment, bytes }) => ({
							name: attachment.originalFilename,
							mime: attachment.mime,
							size: attachment.size,
							content: bytes,
						})),
					);
					const llmClient = await this._app.agentManager.prepareSessionLlmClient(session, endpoint);
					await session.submitUserMessage(
						{
							text: message.text,
							attachments: copied.map((file, index) =>
								session.fileHandles.attach({ ...file, voice: message.attachments[index].voice }),
							),
							quote: message.quote,
							useSkill: message.useSkill,
							useSkillWorkspaceId: message.useSkillWorkspaceId,
							openCatalogName: message.openCatalogName,
							openItemPath: message.openItemPath,
							llmClient,
							ctx,
							commands: this._commands,
						},
						this._app,
					);
					sent = true;
					return session;
				} finally {
					if (!sent) await sessions.delete(session.id);
				}
			});
			return target ? { sessionId: target.id, movedSession: target.toSnapshot() } : { sessionId };
		}

		const session = await sessions.getOrRestore(sessionId, clientSession);
		if (!session) return { sessionId, error: "session_not_found" };

		const trimmed = text.trim();
		assert(trimmed || attachments.length > 0, "agent/message/send: empty_message");
		assert(getAgentMode() === "full" || attachments.length === 0, "agent/message/send: attachments_not_allowed");
		const uploadedAttachments = await attachments.mapAsync((attachment) =>
			this._app.agentManager.attachments.resolveUploaded(sessionId, attachment),
		);

		const llmClient = await this._app.agentManager.prepareSessionLlmClient(session, endpoint);

		const persistedAttachments = uploadedAttachments.map((stored) => session.fileHandles.attach(stored));

		const { queued } = await session.submitUserMessage(
			{
				text: trimmed,
				attachments: persistedAttachments,
				quote,
				useSkill,
				useSkillWorkspaceId,
				openCatalogName,
				openItemPath,
				llmClient,
				ctx,
				commands: this._commands,
			},
			this._app,
			steer,
		);

		await this._app.agentManager.sessions.clearDraft(sessionId).catch(() => {});

		return queued ? { sessionId, queued: true as const } : { sessionId };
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
			queuedMessageId: typeof b.queuedMessageId === "string" ? b.queuedMessageId : undefined,
			text: String(b.text ?? ""),
			steer: b.steer === true,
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
