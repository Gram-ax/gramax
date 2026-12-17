import { getExecutingEnvironment } from "@app/resolveModule/env";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApi, useDeferApi } from "@core-ui/hooks/useApi";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	clearActiveSessionId,
	dropSessionsOfOtherOwner,
	getActiveSessionId,
	getSessions,
	removeSession as storeRemoveSession,
	setActiveSessionId as storeSetActiveSessionId,
	setSessions as storeSetSessions,
	upsertSession,
	useStoredSessions,
} from "../store/AgentStore";
import { setChatState } from "../store/ChatStore";
import type { AgentSessionError, SessionStatePayload, SessionTabItem } from "../types/chat";

const LIST_OPTS = { consumeError: true } as const;
const POST_OPTS = {
	method: Method.POST,
	mime: MimeTypes.json,
	consumeError: true,
} as const;

type SessionListResponse = { sessions: SessionStatePayload[] };

let sessionsRestored = false;

export const useAgentSessions = () => {
	const [sessions, setSessions] = useState<SessionTabItem[]>([]);
	const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
	const [sessionLoading, setSessionLoading] = useState(true);
	const [sessionError, setSessionError] = useState<AgentSessionError | null>(null);
	const pendingDraftTransferRef = useRef<{ fromId: string; toId: string } | null>(null);
	const storedSessions = useStoredSessions();
	const userId = PageDataContextService.value.user.info?.id ?? "";

	useEffect(() => {
		setSessions((prev) => {
			let changed = false;
			const next = prev.map((s) => {
				const stored = storedSessions.find((z) => z.id === s.id);
				if (!stored) return s;
				const events = Array.isArray(stored.events) ? stored.events : [];
				const hasUserMessage = events.some((e) => e.type === "user_message");
				const title = stored.title ?? "";
				if (s.hasUserMessage === hasUserMessage && s.title === title) return s;
				changed = true;
				return { ...s, hasUserMessage, title };
			});
			return changed ? next : prev;
		});
	}, [storedSessions]);

	const { call: callList } = useApi<SessionListResponse>({
		url: (api) => api.getAgentSessionListUrl(),
		opts: LIST_OPTS,
	});
	const { call: callRestore } = useDeferApi<void>({
		url: (api) => api.getAgentSessionRestoreUrl(),
		opts: POST_OPTS,
	});
	const { call: callCreate } = useDeferApi<SessionStatePayload>({
		url: (api) => api.getAgentSessionCreateUrl(),
		opts: POST_OPTS,
	});
	const { call: callDelete } = useDeferApi<void>({ opts: POST_OPTS });
	const { call: callRename } = useDeferApi<void>({
		url: (api) => api.getAgentSessionRenameUrl(),
		opts: POST_OPTS,
	});

	const activate = useCallback((id: string | null) => {
		setActiveSessionId(id);
		if (id) storeSetActiveSessionId(id);
		else clearActiveSessionId();
	}, []);

	const openSession = useCallback(
		(session: SessionStatePayload & { id: string }, shouldActivate = true) => {
			const { id, title, events } = session;
			const tab = {
				id,
				title: title ?? "",
				createdAt: events?.[0]?.ts ?? Date.now(),
				hasUserMessage: events?.some((event) => event.type === "user_message") ?? false,
			};
			setSessions((prev) => (prev.some((s) => s.id === id) ? prev : [tab, ...prev]));
			upsertSession(session);
			if (shouldActivate) activate(id);
		},
		[activate],
	);

	const restoreSessions = useCallback(async () => {
		const activeSessionId = getActiveSessionId();
		await callRestore({
			opts: {
				body: JSON.stringify({
					activeSessionId,
				}),
			},
		});
	}, [callRestore]);

	const fetchSessions = useCallback(async (): Promise<SessionTabItem[]> => {
		try {
			const data = getExecutingEnvironment() === "docportal" ? { sessions: getSessions() } : await callList();
			if (data && Array.isArray(data.sessions)) {
				const mappedSessions: SessionTabItem[] = data.sessions
					.flatMap((s) => {
						const id = s.id;
						if (!id) return [];
						const events = Array.isArray(s.events) ? s.events : [];
						const firstUserMessage = events.find((e) => e.type === "user_message");
						const title = s.title ?? "";
						const createdAt = events[0]?.ts ?? Date.now();

						return [
							{
								id,
								title,
								createdAt,
								hasUserMessage: !!firstUserMessage,
							},
						];
					})
					.sort((a, b) => b.createdAt - a.createdAt);

				setSessions(mappedSessions);
				storeSetSessions(data.sessions);
				return mappedSessions;
			}
			return [];
		} finally {
			setSessionLoading(false);
		}
	}, [callList]);

	const consumeDraftTransfer = useCallback((fromId: string, toId: string): boolean => {
		const pending = pendingDraftTransferRef.current;
		pendingDraftTransferRef.current = null;
		return !!pending && pending.fromId === fromId && pending.toId === toId;
	}, []);

	const createNewSession = useCallback(
		async (onBeforeActivate?: (newId: string) => void): Promise<string | null> => {
			setSessionLoading(true);
			setSessionError(null);
			try {
				const data = await callCreate({
					opts: { body: JSON.stringify({}) },
				});

				if (!data?.id) {
					setSessionError({
						retry: () => void createSessionRef.current(),
					});
					return null;
				}

				onBeforeActivate?.(data.id);
				openSession({ ...data, id: data.id });
				return data.id;
			} finally {
				setSessionLoading(false);
			}
		},
		[callCreate, openSession],
	);

	const createSession = useCallback(async (): Promise<string | null> => {
		const fromId = activeSessionId;
		const empty = sessions.find((s) => !s.hasUserMessage);
		if (empty) {
			pendingDraftTransferRef.current = fromId && fromId !== empty.id ? { fromId, toId: empty.id } : null;
			activate(empty.id);
			return empty.id;
		}
		return createNewSession((newId) => {
			pendingDraftTransferRef.current = fromId && fromId !== newId ? { fromId, toId: newId } : null;
		});
	}, [activeSessionId, sessions, createNewSession, activate]);

	const ensureActiveSession = useCallback(
		async (candidateId: string | null) => {
			if (candidateId) activate(candidateId);
			else await createNewSession();
		},
		[activate, createNewSession],
	);

	useEffect(() => {
		const initSessions = async () => {
			if (getExecutingEnvironment() === "docportal") dropSessionsOfOtherOwner(userId);
			const preferredSessionId = getActiveSessionId();
			if (!sessionsRestored && getExecutingEnvironment() !== "docportal") {
				sessionsRestored = true;
				await restoreSessions();
			}
			const restoredSessions = await fetchSessions();
			const resolvedActiveId = restoredSessions.some((session) => session.id === preferredSessionId)
				? preferredSessionId
				: (restoredSessions[0]?.id ?? null);
			await ensureActiveSession(resolvedActiveId);
		};
		void initSessions();
	}, [fetchSessions, restoreSessions, ensureActiveSession, userId]);

	const selectSession = useCallback(
		(id: string) => {
			pendingDraftTransferRef.current =
				activeSessionId && activeSessionId !== id ? { fromId: activeSessionId, toId: id } : null;
			activate(id);
		},
		[activate, activeSessionId],
	);

	const deleteSession = useCallback(
		async (id: string) => {
			pendingDraftTransferRef.current = null;
			setSessionError(null);
			const prevSessions = sessions;
			const prevStoreSessions = getSessions();
			const prevActiveSessionId = activeSessionId;

			const nextSessions = sessions.filter((s) => s.id !== id);
			const nextActiveId = activeSessionId === id ? (nextSessions[0]?.id ?? null) : activeSessionId;

			storeRemoveSession(id);
			setSessions(nextSessions);

			if (nextActiveId && nextActiveId !== activeSessionId) activate(nextActiveId);

			let failed = false;
			await callDelete({
				url: (api) => api.getAgentSessionDeleteUrl(id),
				onError: () => {
					failed = true;
				},
			});

			if (failed) {
				setSessions(prevSessions);
				storeSetSessions(prevStoreSessions);
				activate(prevActiveSessionId);
				setSessionError({
					retry: () => void deleteSessionRef.current(id),
				});
				return;
			}

			await ensureActiveSession(nextActiveId);
		},
		[activeSessionId, callDelete, ensureActiveSession, sessions, activate],
	);

	const renameSession = useCallback(
		async (id: string, rawTitle: string) => {
			const title = rawTitle.trim();
			const session = sessions.find((s) => s.id === id);
			if (!title || !session || session.title === title) return;
			setSessionError(null);

			const prevTitle = session.title;
			const applyTitle = (next: string) => {
				setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title: next } : s)));
				const stored = getSessions().find((s) => s.id === id);
				if (stored) upsertSession({ ...stored, title: next });
			};

			applyTitle(title);

			let failed = false;
			await callRename({
				opts: { body: JSON.stringify({ sessionId: id, title }) },
				onError: () => {
					failed = true;
				},
			});

			if (!failed) return;
			applyTitle(prevTitle);
			setSessionError({
				retry: () => void renameSessionRef.current(id, title),
			});
		},
		[callRename, sessions],
	);

	const selectSessionRef = useRef(selectSession);
	selectSessionRef.current = selectSession;
	const deleteSessionRef = useRef(deleteSession);
	deleteSessionRef.current = deleteSession;
	const renameSessionRef = useRef(renameSession);
	renameSessionRef.current = renameSession;
	const createSessionRef = useRef(createSession);
	createSessionRef.current = createSession;

	useEffect(() => {
		setChatState({
			onSelectSession: (id) => selectSessionRef.current(id),
			onNewSession: () => void createSessionRef.current(),
			onCloseTab: (id) => void deleteSessionRef.current(id),
			onRenameSession: (id, title) => void renameSessionRef.current(id, title),
		});
	}, []);

	useEffect(() => {
		setChatState({ sessions, activeSessionId, sessionLoading });
	}, [sessions, activeSessionId, sessionLoading]);

	return {
		sessions,
		activeSessionId,
		sessionLoading,
		sessionError,
		createSession,
		openSession,
		selectSession,
		removeSession: deleteSession,
		renameSession,
		consumeDraftTransfer,
	};
};
