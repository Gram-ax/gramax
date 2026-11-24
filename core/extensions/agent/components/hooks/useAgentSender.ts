import { getExecutingEnvironment } from "@app/resolveModule/env";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApi, useDeferApi } from "@core-ui/hooks/useApi";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { AgentErrorType } from "@ext/agent/core/agentError";
import type { AgentEvent } from "@ext/agent/core/events";
import type {
	AgentLlmEndpoint,
	AgentLlmImageRecognitionModel,
	AgentLlmModelSelection,
	AiAgentModel,
} from "@ext/agent/llm";
import { useGesCloudAnalytics } from "@ext/enterprise-cloud/ui-logic/analytics/GesCloudAnalyticsProvider";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { useWorkspaceAi } from "@ext/workspace/components/useWorkspaceAi";
import { useCallback } from "react";
import { useAgentChatHealthcheck } from "../store/AgentChatHealthcheckStore";
import {
	getSessions,
	markSessionModelUsed,
	setSessionBrowserAllowed,
	useActiveSessionBrowserAllowed,
} from "../store/AgentStore";
import { setQuote, useChatQuote } from "../store/ChatStore";
import type { AgentErrorRetryWith, SessionStatePayload } from "../types/chat";
import { snapshotAgentSession } from "../utils/agentSessionActivity";
import { useAgentPollTick } from "./useAgentPollTick";
import { useDraftPersistence } from "./useDraftPersistence";
import { type SelectedAgentModel, useSelectedAgentModel } from "./useSelectedAgentModel";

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

const toImageRecognitionModel = (model: AiAgentModel): AgentLlmImageRecognitionModel => ({
	model: model.id,
	modelType: model.type,
	modelName: model.name,
	protocol: model.protocol,
});

const toModelSelection = ({ model, reasoningEffort }: SelectedAgentModel): AgentLlmModelSelection => ({
	model: model.id,
	modelType: model.type,
	modelName: model.name,
	protocol: model.protocol,
	reasoningEffort,
});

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

const getAgentChatUrl = (baseUrl: string | undefined) => {
	if (!baseUrl) return undefined;
	const trimmed = baseUrl.replace(/\/+$/, "");
	return `${trimmed}/ai-agent/chat`;
};

const getAgentAudioUrl = (baseUrl: string | undefined) => {
	if (!baseUrl) return undefined;
	const trimmed = baseUrl.replace(/\/+$/, "");
	return `${trimmed}/ai-agent/audio`;
};

const toManagedEndpoint = ({
	isPortal,
	gesUrl,
	gesToken,
	gesCloudUrl,
	modelSelection,
}: {
	isPortal: boolean;
	gesUrl?: string;
	gesToken: string;
	gesCloudUrl?: string;
	modelSelection: AgentLlmModelSelection & { imageRecognitionModel?: AgentLlmImageRecognitionModel };
}): AgentLlmEndpoint => {
	if (isPortal) return { kind: "enterprise", url: "", audioUrl: "", token: "", ...modelSelection };
	if (gesUrl)
		return {
			kind: "enterprise",
			url: getAgentChatUrl(gesUrl) ?? "",
			audioUrl: getAgentAudioUrl(gesUrl) ?? "",
			token: gesToken,
			...modelSelection,
		};
	return {
		kind: "enterpriseCloud",
		url: getAgentChatUrl(gesCloudUrl) ?? "",
		audioUrl: getAgentAudioUrl(gesCloudUrl) ?? "",
		...modelSelection,
	};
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
}: Args) => {
	const workspacePath = WorkspaceService.current()?.path ?? "";
	const sourceDatas = SourceDataService.value;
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
		setSending,
		sendingRef,
		showAgentThinking,
		setShowAgentThinkingIfChanged,
		sessionSnapshotRef,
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
		restoreBaseline,
	} = useDraftPersistence(sessionId, sendingRef);

	const quote = useChatQuote();

	const { call: callCancel } = useApi<void>({
		url: (api) => api.getAgentSessionCancelUrl(sessionId ?? ""),
		opts: CANCEL_OPTS,
	});

	const { gesUrl } = PageDataContextService.value.conf.enterprise;
	const { url: gesCloudUrl, enabled: gesCloudEnabled } = PageDataContextService.value.conf.enterpriseCloud;
	const selection = useSelectedAgentModel();
	const { imageRecognitionModel } = useAgentChatHealthcheck();
	const analytics = useGesCloudAnalytics();

	const resolveEndpoint = useCallback(
		async (activeId: string): Promise<AgentLlmEndpoint | AgentErrorType | null> => {
			if (getExecutingEnvironment() === "docportal" || gesUrl || (gesCloudUrl && gesCloudEnabled)) {
				if (!selection) return null;
				const modelSelection = toModelSelection(selection);
				markSessionModelUsed(activeId, {
					type: modelSelection.modelType,
					name: modelSelection.modelName,
					reasoningEffort: modelSelection.reasoningEffort,
				});
				return toManagedEndpoint({
					isPortal: getExecutingEnvironment() === "docportal",
					gesUrl,
					gesToken: getEnterpriseSourceData(sourceDatas ?? [], gesUrl)?.token ?? "",
					gesCloudUrl,
					modelSelection: {
						...modelSelection,
						imageRecognitionModel: imageRecognitionModel && toImageRecognitionModel(imageRecognitionModel),
					},
				});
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
		[gesCloudEnabled, gesCloudUrl, gesUrl, getWorkspaceAiData, imageRecognitionModel, selection],
	);

	const send = useCallback(async () => {
		const apiUrlCreator = getApiUrlCreator();
		const text = draft.trim();
		if (!text || sending) return;

		const pickedAttachments = attachments;
		const pickedSkill = selectedSkill;
		const pickedQuote = quote;
		const restoreDraft = () => {
			setDraft(text);
			setAttachments(pickedAttachments);
			setQuote(pickedQuote);
			if (sessionId) {
				persistDraft(sessionId, text, pickedSkill, pickedAttachments, pickedQuote);
				restoreBaseline(text, pickedSkill, pickedAttachments, pickedQuote);
			}
		};
		setSending(true);
		sendingRef.current = true;
		sessionSnapshotRef.current = snapshotAgentSession(null);
		setShowAgentThinkingIfChanged(true);
		flushDraft();
		setDraft("");
		setAttachments([]);
		setQuote(null);

		try {
			const activeId = sessionId;
			if (!activeId) {
				restoreDraft();
				return;
			}

			clearOnSend(activeId, pickedSkill);

			const endpoint = await resolveEndpoint(activeId);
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
				sessionId: activeId,
				text,
				endpoint,
				attachments: pickedAttachments,
				quote: pickedQuote ?? undefined,
				openCatalogName,
				openItemPath,
				useSkill: pickedSkill?.name,
				useSkillWorkspaceId: pickedSkill?.workspaceId,
			};
			let { ok, data } = await requestMessageSend(url, body);
			if (getExecutingEnvironment() === "docportal" && data?.error === "session_not_found") {
				const clientSession = getSessions().find((s) => s.id === activeId);
				({ ok, data } = await requestMessageSend(url, { ...body, clientSession }));
			}

			if (!ok || !data || data.error) {
				restoreDraft();
				appendError(sendErrorType(data), "send");
				return;
			}
		} catch {
			restoreDraft();
			appendError(AgentErrorType.SendFailed, "send");
		} finally {
			sendingRef.current = false;
			await pollTickRef.current();
		}
	}, [
		analytics,
		appendError,
		attachments,
		clearOnSend,
		draft,
		flushDraft,
		openCatalogName,
		openItemPath,
		persistDraft,
		pollTickRef,
		quote,
		resolveEndpoint,
		restoreBaseline,
		selectedSkill,
		sending,
		sendingRef,
		sessionId,
		sessionSnapshotRef,
		setAttachments,
		setDraft,
		setSending,
		startPolling,
		setShowAgentThinkingIfChanged,
		getApiUrlCreator,
	]);

	const retry = useCallback(async () => {
		if (!sessionId || sending) return;
		setSending(true);
		sendingRef.current = true;
		sessionSnapshotRef.current = snapshotAgentSession(null);
		setShowAgentThinkingIfChanged(true);

		try {
			const apiUrlCreator = getApiUrlCreator();
			const endpoint = await resolveEndpoint(sessionId);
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
			if (!ok || !data || data.error) appendError(sendErrorType(data), "retry");
		} catch {
			appendError(AgentErrorType.SendFailed, "retry");
		} finally {
			sendingRef.current = false;
			await pollTickRef.current();
		}
	}, [
		appendError,
		getApiUrlCreator,
		pollTickRef,
		resolveEndpoint,
		sending,
		sendingRef,
		sessionId,
		sessionSnapshotRef,
		setSending,
		setShowAgentThinkingIfChanged,
		startPolling,
	]);

	const cancel = useCallback(async () => {
		if (!sessionId) return;
		sendingRef.current = false;
		setShowAgentThinkingIfChanged(false);
		sessionSnapshotRef.current = snapshotAgentSession(null);
		stopPolling();
		await callCancel();
		await pollTickRef.current();
	}, [
		callCancel,
		pollTickRef,
		sendingRef,
		sessionId,
		sessionSnapshotRef,
		stopPolling,
		setShowAgentThinkingIfChanged,
	]);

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
		retry,
		cancel,
		sending,
		hydrating,
		showAgentThinking,
	};
};
