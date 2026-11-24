import { mapAgentTimelineToViewModel } from "@ext/agent/components/utils/agentTimeline";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { setChatState } from "../store/ChatStore";
import { useAgentOpenCatalogPaths } from "./useAgentOpenCatalogPaths";
import { useAgentSender } from "./useAgentSender";
import { useAgentSession } from "./useAgentSession";
import { useAgentTimeline } from "./useAgentTimeline";
import { useSessionPolling } from "./useSessionPolling";

export const useAgentChat = (sessionId: string | null) => {
	const { openCatalogName, openItemPath } = useAgentOpenCatalogPaths();

	const { timeline, applyEvents, replaceEvents, appendError, dismissErrors, reset } = useAgentTimeline();

	const { start: startPolling, stop: stopPolling } = useSessionPolling();

	const { sessionLoading, sessionError, fetchSessionState, applySessionState } = useAgentSession({
		sessionId,
		openCatalogName,
		openItemPath,
		applyEvents,
		replaceEvents,
		resetTimeline: reset,
		stopPolling,
	});

	const {
		draft,
		setDraft,
		attachments,
		setAttachments,
		selectedSkillName,
		setSelectedSkillName,
		browserAllowed,
		setBrowserAllowed,
		send,
		retry,
		cancel,
		sending,
		hydrating,
		showAgentThinking,
	} = useAgentSender({
		sessionId,
		sessionLoading,
		openCatalogName,
		openItemPath,
		fetchSessionState,
		applySessionState,
		startPolling,
		stopPolling,
		appendError,
	});

	const vm = useMemo(() => mapAgentTimelineToViewModel(timeline), [timeline]);

	useLayoutEffect(() => {
		setChatState({
			messages: [],
			messagesSessionId: sessionId,
			streamingMessageId: null,
			streamText: "",
			showAgentThinking: false,
		});
	}, [sessionId]);

	const sendRef = useRef(send);
	sendRef.current = send;
	const retryRef = useRef(retry);
	retryRef.current = retry;
	const cancelRef = useRef(cancel);
	cancelRef.current = cancel;
	const setBrowserAllowedRef = useRef(setBrowserAllowed);
	setBrowserAllowedRef.current = setBrowserAllowed;

	// biome-ignore lint/correctness/useExhaustiveDependencies: it's ok
	useEffect(() => {
		setChatState({
			onDraftChange: setDraft,
			onAttachmentsChange: setAttachments,
			onSkillChange: setSelectedSkillName,
			onBrowserAllowedChange: (allowed) => setBrowserAllowedRef.current(allowed),
			onSubmit: () => void sendRef.current(),
			onCancel: () => void cancelRef.current(),
			onRetry: (retryWith) => {
				if (retryWith === "retry") return void retryRef.current();
				dismissErrors();
				void sendRef.current();
			},
		});
	}, []);

	useEffect(() => {
		setChatState({
			messages: vm.messages,
			streamingMessageId: vm.streamingMessageId,
			streamText: vm.streamText,
			showAgentThinking,
		});
	}, [vm.messages, vm.streamingMessageId, vm.streamText, showAgentThinking]);

	useEffect(() => {
		setChatState({
			draft,
			attachments,
			selectedSkillName,
			browserAllowed,
			isSending: sending,
			hydrating,
			catalogName: openCatalogName,
		});
	}, [draft, attachments, selectedSkillName, browserAllowed, sending, openCatalogName, hydrating]);

	return {
		timeline,
		draft,
		setDraft,
		attachments,
		setAttachments,
		selectedSkillName,
		setSelectedSkillName,
		send,
		cancel,
		sending,
		showAgentThinking,
		sessionLoading,
		sessionError,
	};
};
