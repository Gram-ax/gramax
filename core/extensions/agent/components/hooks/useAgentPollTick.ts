import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getSessions } from "../store/AgentStore";
import type { SessionStatePayload } from "../types/chat";
import {
	type AgentSessionSnapshot,
	shouldShowAgentThinkingSpinner,
	snapshotAgentSession,
} from "../utils/agentSessionActivity";

type Args = {
	sessionId: string | null;
	sessionLoading: boolean;
	openCatalogName: string | null;
	openItemPath: string | null;
	fetchSessionState: () => Promise<SessionStatePayload | null>;
	flushAndRefresh: (state: SessionStatePayload | null) => void;
	startPolling: (tick: () => Promise<void> | void) => void;
	stopPolling: () => void;
};

type ActiveSession = { id: string; request: symbol | null };

export const useAgentPollTick = ({
	sessionId,
	sessionLoading,
	openCatalogName,
	openItemPath,
	fetchSessionState,
	flushAndRefresh,
	startPolling,
	stopPolling,
}: Args) => {
	const [sending, setSending] = useState(false);
	const [showAgentThinking, setShowAgentThinking] = useState(false);
	const sendingRef = useRef(false);
	const sessionSnapshotRef = useRef<AgentSessionSnapshot>(snapshotAgentSession(null));
	const activeSession = useRef<ActiveSession | null>(null);

	useLayoutEffect(() => {
		if (!sessionId) return;
		const session: ActiveSession = { id: sessionId, request: null };
		activeSession.current = session;
		return () => {
			activeSession.current = null;
		};
	}, [sessionId]);

	const setShowAgentThinkingIfChanged = useCallback((next: boolean) => {
		setShowAgentThinking((prev) => (prev === next ? prev : next));
	}, []);

	const syncBusyState = useCallback(
		(snapshot: AgentSessionSnapshot, stopWhenIdle = true) => {
			const busy = snapshot.processing || sendingRef.current;
			setSending(busy);
			setShowAgentThinkingIfChanged(shouldShowAgentThinkingSpinner(snapshot, { isSending: sendingRef.current }));
			if (!busy) {
				const session = activeSession.current;
				if (session) session.request = null;
				if (stopWhenIdle) stopPolling();
				setShowAgentThinkingIfChanged(false);
			}
			return busy;
		},
		[stopPolling, setShowAgentThinkingIfChanged],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset sending state on session change
	useEffect(() => {
		setSending(false);
		sendingRef.current = false;
		if (!sessionId) {
			setShowAgentThinkingIfChanged(false);
			return;
		}
		const cached = getSessions().find((s) => s.id === sessionId);
		sessionSnapshotRef.current = cached ? snapshotAgentSession(cached) : snapshotAgentSession(null);
		syncBusyState(sessionSnapshotRef.current);
	}, [sessionId]);

	const pollTick = useCallback(
		async (afterSendFailure = false): Promise<boolean> => {
			const session = activeSession.current;
			if (!session) return false;

			const { request } = session;
			const wasSending = sendingRef.current;
			const state = await fetchSessionState().catch(() => null);
			if (activeSession.current !== session) return false;
			if (session.request !== request || sendingRef.current !== wasSending) return false;
			if (!state) {
				// A lost response can follow an accepted send. Keep polling for its result.
				if (afterSendFailure) syncBusyState(sessionSnapshotRef.current, false);
				return true;
			}

			flushAndRefresh(state);
			sessionSnapshotRef.current = snapshotAgentSession(state);
			return syncBusyState(sessionSnapshotRef.current);
		},
		[fetchSessionState, flushAndRefresh, syncBusyState],
	);

	const pollTickRef = useRef(pollTick);
	pollTickRef.current = pollTick;

	const startSending = useCallback(
		(id: string, allowFollowUp = false): symbol | null => {
			const session = activeSession.current;
			if (session?.id !== id || sendingRef.current) return null;
			const isFollowUp = session.request !== null || sessionSnapshotRef.current.processing;
			if (isFollowUp && !allowFollowUp) return null;

			const request = Symbol();
			session.request = request;
			sendingRef.current = true;
			if (!isFollowUp) {
				sessionSnapshotRef.current = snapshotAgentSession(null);
				setShowAgentThinkingIfChanged(true);
			}
			setSending(true);
			return request;
		},
		[setShowAgentThinkingIfChanged],
	);

	const isCurrentRequest = useCallback((request: symbol) => activeSession.current?.request === request, []);

	const finishSending = useCallback(
		async (request: symbol, failed: boolean) => {
			if (!isCurrentRequest(request)) return;
			sendingRef.current = false;
			await pollTickRef.current(failed);
		},
		[isCurrentRequest],
	);

	const cancelSending = useCallback(
		(id: string) => {
			const session = activeSession.current;
			if (session?.id !== id) return false;
			session.request = null;
			sendingRef.current = false;
			setShowAgentThinkingIfChanged(false);
			sessionSnapshotRef.current = snapshotAgentSession(null);
			stopPolling();
			return true;
		},
		[setShowAgentThinkingIfChanged, stopPolling],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: resume poll after session load completes
	useEffect(() => {
		if (!sessionId || sessionLoading) return;
		let disposed = false;
		void pollTickRef.current().then((busy) => {
			if (busy && !disposed) startPolling(() => pollTickRef.current().then(() => undefined));
		});
		return () => {
			disposed = true;
		};
	}, [sessionId, sessionLoading, openCatalogName, openItemPath]);

	return {
		sending,
		startSending,
		isCurrentRequest,
		finishSending,
		cancelSending,
		sendingRef,
		showAgentThinking,
		pollTickRef,
	};
};
