import { getExecutingEnvironment } from "@app/resolveModule/env";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApi, useDeferApi } from "@core-ui/hooks/useApi";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { AgentErrorType } from "@ext/agent/core/agentError";
import type { AgentEvent } from "@ext/agent/core/events";
import type { RestoredAgentMessage } from "@ext/agent/core/session";
import type { AgentLlmEndpoint } from "@ext/agent/llm";
import { useGesCloudAnalytics } from "@ext/enterprise-cloud/ui-logic/analytics/GesCloudAnalyticsProvider";
import t from "@ext/localization/locale/translate";
import { useWorkspaceAi } from "@ext/workspace/components/useWorkspaceAi";
import { toast } from "@ui-kit/Toast";
import { useCallback, useRef } from "react";
import {
	getActiveSessionId,
	getSessions,
	markSessionModelUsed,
	setSessionBrowserAllowed,
	useActiveSessionBrowserAllowed,
} from "../store/AgentStore";
import { setQuote, useChatQuote } from "../store/ChatStore";
import type { AgentErrorRetryWith, SessionStatePayload } from "../types/chat";
import { mergeRestoredIntoDraft } from "../utils/mergeRestoredIntoDraft";
import { useAgentPollTick } from "./useAgentPollTick";
import { useDraftPersistence } from "./useDraftPersistence";
import { useManagedAgentEndpoint } from "./useManagedAgentEndpoint";

type MessageSendPayload = {
	sessionId?: string;
	error?: string;
	message?: string;
};

const CANCEL_OPTS = {
	method: Method.POST,
	mime: MimeTypes.json,
	consumeError: true,
} as const;

const sendErrorType = (data: MessageSendPayload | null): AgentErrorType =>
	data?.error === "session_not_found" ? AgentErrorType.SessionRestarted : AgentErrorType.SendFailed;

const requestMessageSend = async (url: Url, body: object) => {
	const res = await FetchService.fetch<MessageSendPayload>(
		url,
		JSON.stringify(body),
		MimeTypes.json,
		Method.POST,
		false,
	);
	return { ok: res.ok, data: (await res.json().catch(() => null)) as MessageSendPayload | null };
};

const getDirectChatCompletionsUrl = (baseUrl: string | undefined) => {
	if (!baseUrl) return undefined;
	const trimmed = baseUrl.replace(/\/+$/, "");
	return `${trimmed}/api/v1/chat/completions`;
};

type Args = {
	sessionId: string | null;
	sessionLoading: boolean;
	openCatalogName: string | null;
	openItemPath: string | null;
	fetchSessionState: () => Promise<SessionStatePayload | null>;
	applySessionState: (data: SessionStatePayload | null) => AgentEvent[];
	startPolling: (tick: () => Promise<void> | void) => void;
	stopPolling: () => void;
	appendError: (errorType: AgentErrorType, retryWith: AgentErrorRetryWith) => void;
	openSession: (session: SessionStatePayload & { id: string }, shouldActivate: boolean) => void;
	consumeDraftTransfer?: (fromId: string, toId: string) => boolean;
};

export const useAgentSender = ({
	sessionId,
	sessionLoading,
	openCatalogName,
	openItemPath,
	fetchSessionState,
	applySessionState,
	startPolling,
	stopPolling,
	appendError,
	openSession,
	consumeDraftTransfer,
}: Args) => {
	const workspacePath = WorkspaceService.current()?.path ?? "";
	const { getData: getWorkspaceAiData } = useWorkspaceAi(workspacePath);
	const getApiUrlCreator = useGetApiUrlCreator();

	const browserAllowed = useActiveSessionBrowserAllowed();
	const { call: callSetBrowserAllowed } = useDeferApi<unknown>({
		url: (api) => api.getAgentBrowserSetAllowedUrl(),
		opts: { method: Method.POST, mime: MimeTypes.json, consumeError: true },
	});

	const setBrowserAllowed = useCallback(
		(allowed: boolean) => {
			if (!sessionId) return;
			setSessionBrowserAllowed(sessionId, allowed);
			void callSetBrowserAllowed({ opts: { body: JSON.stringify({ sessionId, allowed }) } });
		},
		[callSetBrowserAllowed, sessionId],
	);

	const {
		sending,
		startSending,
		isCurrentRequest,
		finishSending,
		cancelSending,
		sendingRef,
		showAgentThinking,
		pollTickRef,
	} = useAgentPollTick({
		sessionId,
		sessionLoading,
		openCatalogName,
		openItemPath,
		fetchSessionState,
		flushAndRefresh: applySessionState,
		startPolling,
		stopPolling,
	});

	const {
		draft,
		setDraft,
		selectedSkill,
		setSelectedSkill,
		draftAttachments: attachments,
		setDraftAttachments: setAttachments,
		hydrating,
		flushDraft,
		persistDraft,
		clearOnSend,
		clearDraft,
		readDraft,
		restoreBaseline,
	} = useDraftPersistence(sessionId, sendingRef, consumeDraftTransfer);

	const quote = useChatQuote();

	const restoreIntoDraft = useCallback(
		(restored: RestoredAgentMessage[]) => {
			const current = readDraft();
			const merged = mergeRestoredIntoDraft(restored, current);
			if (merged === current) return;
			setDraft(merged.text);
			setAttachments(merged.attachments);
			setQuote(merged.quote);
			setSelectedSkill(merged.skill);
			if (!sessionId) return;
			persistDraft(sessionId, merged.text, merged.skill, merged.attachments, merged.quote);
			restoreBaseline(merged.text, merged.skill, merged.attachments, merged.quote);
		},
		[persistDraft, readDraft, restoreBaseline, sessionId, setAttachments, setDraft, setSelectedSkill],
	);

	const { call: callCancel } = useApi<{ restored: RestoredAgentMessage[] }>({
		url: (api) => api.getAgentSessionCancelUrl(sessionId ?? ""),
		opts: CANCEL_OPTS,
	});

	const { call: callEditQueued } = useDeferApi<{ restored?: RestoredAgentMessage }>({ opts: CANCEL_OPTS });
	const editQueued = useCallback(
		async (messageId: string) => {
			if (!sessionId || hydrating) return false;
			const draftBeforeEdit = readDraft();
			const response = await callEditQueued({
				url: (api) => api.getAgentMessageQueueRemoveUrl(sessionId, messageId, true),
			});
			if (!response?.restored) return false;
			if (getActiveSessionId() !== sessionId) {
				const { text, skill, attachments, quote } = mergeRestoredIntoDraft(
					[response.restored],
					draftBeforeEdit,
				);
				persistDraft(sessionId, text, skill, attachments, quote);
				return false;
			}
			restoreIntoDraft([response.restored]);
			await pollTickRef.current();
			return true;
		},
		[callEditQueued, hydrating, persistDraft, pollTickRef, readDraft, restoreIntoDraft, sessionId],
	);

	const { isManaged, endpoint: managedEndpoint } = useManagedAgentEndpoint();
	const { endpoint: newSessionEndpoint } = useManagedAgentEndpoint(true);
	const analytics = useGesCloudAnalytics();

	const resolveEndpoint = useCallback(
		async (activeId: string | null): Promise<AgentLlmEndpoint | AgentErrorType | null> => {
			if (isManaged) {
				if (activeId === null) return newSessionEndpoint;
				if (!managedEndpoint) return null;
				markSessionModelUsed(activeId, {
					type: managedEndpoint.modelType,
					name: managedEndpoint.modelName,
					reasoningEffort: managedEndpoint.reasoningEffort,
				});
				return managedEndpoint;
			}

			const workspaceAiData = await getWorkspaceAiData().catch(() => undefined);
			const workspaceUrl = getDirectChatCompletionsUrl(workspaceAiData?.aiApiUrl);
			if (!workspaceUrl) return AgentErrorType.Unauthorized;
			return {
				kind: "direct",
				url: workspaceUrl,
				apiKey: workspaceAiData?.aiToken ?? "",
				protocol: "openai-completions",
			};
		},
		[getWorkspaceAiData, isManaged, managedEndpoint, newSessionEndpoint],
	);

	const { call: callMoveQueued } = useDeferApi<{ movedSession?: SessionStatePayload & { id: string } }>({
		url: (api) => api.getAgentMessageSendUrl(),
		opts: { method: Method.POST, mime: MimeTypes.json },
	});
	const movingQueued = useRef(false);
	const openQueuedInNewChat = useCallback(
		async (messageId: string) => {
			if (!sessionId || movingQueued.current) return;
			movingQueued.current = true;
			try {
				const endpoint = await resolveEndpoint(null);
				if (!endpoint || typeof endpoint === "string") {
					toast(t("agent.error.send_failed.title"), { status: "error" });
					return;
				}
				const response = await callMoveQueued({
					opts: { body: JSON.stringify({ sessionId, queuedMessageId: messageId, endpoint }) },
				});
				const stillActive = getActiveSessionId() === sessionId;
				if (!response?.movedSession) {
					if (stillActive) await pollTickRef.current();
					return;
				}
				if (endpoint.kind !== "direct")
					analytics?.track({ name: "agent_message_sent", props: { model: endpoint.modelName } });
				openSession(response.movedSession, stillActive);
			} finally {
				movingQueued.current = false;
			}
		},
		[analytics, callMoveQueued, openSession, pollTickRef, resolveEndpoint, sessionId],
	);

	const send = useCallback(
		async (steer?: boolean) => {
			const apiUrlCreator = getApiUrlCreator();
			const text = draft.trim();
			const pickedAttachments = attachments;
			if (!sessionId || (!text && pickedAttachments.length === 0)) return;
			const request = startSending(sessionId, true);
			if (!request) return;

			const pickedSkill = selectedSkill;
			const pickedQuote = quote;
			const restoreDraft = () => {
				if (!isCurrentRequest(request) && getActiveSessionId() !== sessionId) {
					persistDraft(sessionId, text, pickedSkill, pickedAttachments, pickedQuote);
					return;
				}
				restoreIntoDraft([
					{
						text,
						attachments: pickedAttachments,
						quote: pickedQuote ?? undefined,
						useSkill: pickedSkill?.name,
						useSkillWorkspaceId: pickedSkill?.workspaceId,
					},
				]);
			};
			flushDraft();
			clearDraft();

			let failed = true;
			try {
				clearOnSend(sessionId, pickedSkill);

				const endpoint = await resolveEndpoint(sessionId);
				if (!isCurrentRequest(request)) {
					restoreDraft();
					return;
				}
				if (typeof endpoint === "string") {
					restoreDraft();
					appendError(endpoint, "send");
					return;
				}
				if (!endpoint) {
					restoreDraft();
					return;
				}
				if (endpoint.kind !== "direct")
					analytics?.track({ name: "agent_message_sent", props: { model: endpoint.modelName } });

				startPolling(() => pollTickRef.current().then(() => undefined));

				// DeferApi does not support parallel requests
				const url = apiUrlCreator.getAgentMessageSendUrl();
				const body = {
					sessionId,
					text,
					endpoint,
					...(steer && { steer }),
					attachments: pickedAttachments.map((attachment) => {
						const { voice } = attachment;
						if (!voice) return attachment;
						const transcript = voice.transcript?.trim();
						return {
							...attachment,
							voice: { ...voice, transcriptInMessage: !!transcript && text.includes(transcript) },
						};
					}),
					quote: pickedQuote ?? undefined,
					openCatalogName,
					openItemPath,
					useSkill: pickedSkill?.name,
					useSkillWorkspaceId: pickedSkill?.workspaceId,
				};
				let { ok, data } = await requestMessageSend(url, body);
				if (
					isCurrentRequest(request) &&
					getExecutingEnvironment() === "docportal" &&
					data?.error === "session_not_found"
				) {
					const clientSession = getSessions().find((s) => s.id === sessionId);
					({ ok, data } = await requestMessageSend(url, { ...body, clientSession }));
				}

				if (!ok || !data || data.error) {
					restoreDraft();
					if (isCurrentRequest(request)) appendError(sendErrorType(data), "send");
					return;
				}
				failed = false;
			} catch {
				restoreDraft();
				if (isCurrentRequest(request)) appendError(AgentErrorType.SendFailed, "send");
			} finally {
				await finishSending(request, failed);
			}
		},
		[
			analytics,
			appendError,
			attachments,
			clearDraft,
			clearOnSend,
			draft,
			finishSending,
			flushDraft,
			isCurrentRequest,
			openCatalogName,
			openItemPath,
			persistDraft,
			pollTickRef,
			quote,
			resolveEndpoint,
			restoreIntoDraft,
			selectedSkill,
			sessionId,
			startPolling,
			startSending,
			getApiUrlCreator,
		],
	);

	const retry = useCallback(async () => {
		if (!sessionId || sending) return;
		const request = startSending(sessionId);
		if (!request) return;

		let failed = true;
		try {
			const apiUrlCreator = getApiUrlCreator();
			const endpoint = await resolveEndpoint(sessionId);
			if (!isCurrentRequest(request)) return;
			if (typeof endpoint === "string") {
				appendError(endpoint, "retry");
				return;
			}
			if (!endpoint) return;
			startPolling(() => pollTickRef.current().then(() => undefined));
			const clientSession =
				getExecutingEnvironment() === "docportal" ? getSessions().find((s) => s.id === sessionId) : undefined;
			const { ok, data } = await requestMessageSend(apiUrlCreator.getAgentMessageRetryUrl(), {
				sessionId,
				endpoint,
				clientSession,
			});
			if (!isCurrentRequest(request)) return;
			if (!ok || !data || data.error) {
				appendError(sendErrorType(data), "retry");
				return;
			}
			failed = false;
		} catch {
			if (isCurrentRequest(request)) appendError(AgentErrorType.SendFailed, "retry");
		} finally {
			await finishSending(request, failed);
		}
	}, [
		appendError,
		finishSending,
		getApiUrlCreator,
		isCurrentRequest,
		pollTickRef,
		resolveEndpoint,
		sending,
		sessionId,
		startPolling,
		startSending,
	]);

	const cancel = useCallback(async () => {
		if (!sessionId || !cancelSending(sessionId)) return;
		const draftBeforeCancel = readDraft();
		const response = await callCancel();
		const restored = response?.restored ?? [];
		if (getActiveSessionId() !== sessionId) {
			if (restored.length) {
				const { text, skill, attachments, quote } = mergeRestoredIntoDraft(restored, draftBeforeCancel);
				persistDraft(sessionId, text, skill, attachments, quote);
			}
			return;
		}
		restoreIntoDraft(restored);
		if ((await pollTickRef.current()) && getActiveSessionId() === sessionId) {
			startPolling(() => pollTickRef.current().then(() => undefined));
		}
	}, [callCancel, cancelSending, persistDraft, pollTickRef, readDraft, restoreIntoDraft, sessionId, startPolling]);

	return {
		draft,
		setDraft,
		attachments,
		setAttachments,
		selectedSkill,
		setSelectedSkill,
		browserAllowed,
		setBrowserAllowed,
		send,
		editQueued,
		openQueuedInNewChat,
		retry,
		cancel,
		sending,
		hydrating,
		showAgentThinking,
	};
};
