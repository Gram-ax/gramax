import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import type { AgentQuote } from "@ext/agent/core/events";
import { useCallback, useEffect, useRef, useState } from "react";
import { getChatQuote, setQuote, useChatQuote } from "../store/ChatStore";
import type { AgentDraftSnapshot, AgentDraftType, SelectedSkill } from "../types/chat";
import { draftFieldsOfSkill, isSameSkill, skillOfDraft } from "../utils/selectedSkill";

const getJson = async <T>(url: Url): Promise<T | null> => {
	try {
		const res = await FetchService.fetch<T>(url, undefined, MimeTypes.json, Method.GET, false);
		if (!res.ok) return null;
		return (await res.json().catch(() => null)) as T | null;
	} catch {
		return null;
	}
};

const postJson = async <T>(url: Url, body: object): Promise<T | null> => {
	try {
		const res = await FetchService.fetch<T>(url, JSON.stringify(body), MimeTypes.json, Method.POST, false);
		if (!res.ok) return null;
		return (await res.json().catch(() => null)) as T | null;
	} catch {
		return null;
	}
};

const areDraftAttachmentsEqual = (a: StoredAttachment[], b: StoredAttachment[]): boolean =>
	a.length === b.length &&
	a.every(
		(left, index) =>
			left.storagePath === b[index].storagePath &&
			left.voice?.transcript === b[index].voice?.transcript &&
			left.voice?.transcriptInMessage === b[index].voice?.transcriptInMessage,
	);

const areQuotesEqual = (a: AgentQuote | null, b: AgentQuote | null): boolean =>
	a === b || (!!a && !!b && a.text === b.text && a.catalogName === b.catalogName && a.itemPath === b.itemPath);

const hasDraftContent = (draft: AgentDraftType): boolean =>
	Boolean(draft.text.trim() || draft.skill?.name || draft.attachments.length > 0 || draft.quote?.text?.trim());

const mergeMovedDraft = (target: AgentDraftType, moved: AgentDraftType): AgentDraftType => ({
	text: [target.text, moved.text].filter((part) => part.trim()).join("\n\n"),
	skill: moved.skill ?? target.skill,
	attachments: [...target.attachments, ...moved.attachments],
	quote: moved.quote ?? target.quote,
});

export const useDraftPersistence = (
	sessionId: string | null,
	sendingRef: { current: boolean },
	consumeDraftTransfer?: (fromId: string, toId: string) => boolean,
) => {
	const [draft, setDraft] = useState("");
	const [selectedSkill, setSelectedSkill] = useState<SelectedSkill | null>(null);
	const [draftAttachments, setDraftAttachments] = useState<StoredAttachment[]>([]);
	const [hydrating, setHydrating] = useState(false);
	const quote = useChatQuote();
	const getApiUrlCreator = useGetApiUrlCreator();

	const loadDraft = useCallback(
		(sid: string) => getJson<AgentDraftSnapshot | null>(getApiUrlCreator().getAgentSessionDraftUrl(sid)),
		[getApiUrlCreator],
	);

	const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const hydratedFor = useRef<string | null>(null);
	const hydratedBaseline = useRef<AgentDraftType | null>(null);
	const dirtyRef = useRef(false);
	const prevSessionIdRef = useRef<string | null>(null);
	const latestSessionIdRef = useRef<string | null>(sessionId);
	latestSessionIdRef.current = sessionId;
	const activeTransferRef = useRef<Promise<void>>(Promise.resolve());

	const draftRef = useRef(draft);
	draftRef.current = draft;
	const selectedSkillRef = useRef(selectedSkill);
	selectedSkillRef.current = selectedSkill;
	const draftAttachmentsRef = useRef(draftAttachments);
	draftAttachmentsRef.current = draftAttachments;

	const persistDraftAsync = useCallback(
		(
			sid: string,
			text: string,
			skill: SelectedSkill | null,
			attachments: StoredAttachment[] = [],
			quote: AgentQuote | null = null,
		): Promise<void> => {
			const snapshot: AgentDraftSnapshot = {
				text,
				...draftFieldsOfSkill(skill),
				updatedAt: Date.now(),
				attachments,
				quote,
			};
			return postJson<{ ok: true }>(getApiUrlCreator().getAgentSessionSaveDraftUrl(), {
				sessionId: sid,
				draft: snapshot,
			}).then(() => undefined);
		},
		[getApiUrlCreator],
	);

	const persistDraft = useCallback(
		(
			sid: string,
			text: string,
			skill: SelectedSkill | null,
			attachments: StoredAttachment[] = [],
			quote: AgentQuote | null = null,
		) => {
			void persistDraftAsync(sid, text, skill, attachments, quote);
		},
		[persistDraftAsync],
	);

	const saveSnapshot = useCallback(
		(sid: string) => {
			dirtyRef.current = false;
			persistDraft(sid, draftRef.current, selectedSkillRef.current, draftAttachmentsRef.current, getChatQuote());
		},
		[persistDraft],
	);

	const flushDraft = useCallback(() => {
		if (saveTimer.current) clearTimeout(saveTimer.current);
		saveTimer.current = null;
		dirtyRef.current = false;
	}, []);

	const clearOnSendAsync = useCallback(
		(sid: string, skill: SelectedSkill | null, attachments: StoredAttachment[] = []): Promise<void> =>
			postJson<{ ok: true }>(getApiUrlCreator().getAgentSessionSaveDraftUrl(), {
				sessionId: sid,
				draft: {
					text: "",
					...draftFieldsOfSkill(skill),
					updatedAt: Date.now(),
					attachments,
					quote: null,
				},
			}).then(() => undefined),
		[getApiUrlCreator],
	);

	const clearOnSend = useCallback(
		(sid: string, skill: SelectedSkill | null, attachments: StoredAttachment[] = []) => {
			void clearOnSendAsync(sid, skill, attachments);
		},
		[clearOnSendAsync],
	);

	const clearDraft = useCallback(() => {
		draftRef.current = "";
		draftAttachmentsRef.current = [];
		setDraft("");
		setDraftAttachments([]);
		setQuote(null);
	}, []);

	const readDraft = useCallback(
		(): AgentDraftType => ({
			text: draftRef.current,
			skill: selectedSkillRef.current,
			attachments: draftAttachmentsRef.current,
			quote: getChatQuote(),
		}),
		[],
	);

	const restoreBaseline = useCallback(
		(text: string, skill: SelectedSkill | null, attachments: StoredAttachment[], quote: AgentQuote | null) => {
			hydratedBaseline.current = { text, skill, attachments, quote };
		},
		[],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset + hydrate (or transfer) on session change
	useEffect(() => {
		const prevSid = prevSessionIdRef.current;
		prevSessionIdRef.current = sessionId;

		if (saveTimer.current) {
			clearTimeout(saveTimer.current);
			saveTimer.current = null;
		}

		const outgoing: AgentDraftType = {
			text: draftRef.current,
			skill: selectedSkillRef.current,
			attachments: draftAttachmentsRef.current,
			quote: getChatQuote(),
		};

		const shouldTransfer =
			Boolean(prevSid && sessionId && prevSid !== sessionId && consumeDraftTransfer?.(prevSid, sessionId)) &&
			hasDraftContent(outgoing);

		if (prevSid && prevSid !== sessionId) {
			if (shouldTransfer) {
				dirtyRef.current = false;
			} else if (dirtyRef.current) {
				saveSnapshot(prevSid);
			}
		}

		if (!sessionId) return;

		hydratedFor.current = null;
		hydratedBaseline.current = null;
		setHydrating(true);
		setDraft("");
		setSelectedSkill(null);
		setDraftAttachments([]);
		if (prevSid) setQuote(null);

		let cancelled = false;
		const waitForPreviousTransfer = activeTransferRef.current;

		if (shouldTransfer && prevSid) {
			const transferTask = (async () => {
				await waitForPreviousTransfer;

				const moveAttachmentsResult: { attachments: StoredAttachment[]; failed: StoredAttachment[] } = outgoing
					.attachments.length
					? await postJson<{ attachments?: StoredAttachment[]; failed?: StoredAttachment[] }>(
							getApiUrlCreator().getAgentSessionMoveAttachmentsUrl(),
							{
								fromSessionId: prevSid,
								toSessionId: sessionId,
								attachments: outgoing.attachments,
							},
						).then((res) =>
							res && Array.isArray(res.attachments)
								? {
										attachments: res.attachments,
										failed: Array.isArray(res.failed) ? res.failed : [],
									}
								: { attachments: [], failed: outgoing.attachments },
						)
					: { attachments: [], failed: [] };

				const [loaded] = await Promise.all([
					loadDraft(sessionId),
					clearOnSendAsync(prevSid, null, moveAttachmentsResult.failed),
				]);

				const targetDraft: AgentDraftType = {
					text: loaded?.text ?? "",
					skill: skillOfDraft(loaded),
					attachments: loaded?.attachments ?? [],
					quote: loaded?.quote ?? null,
				};
				const movedDraft = mergeMovedDraft(targetDraft, {
					...outgoing,
					attachments: moveAttachmentsResult.attachments,
				});
				await persistDraftAsync(
					sessionId,
					movedDraft.text,
					movedDraft.skill,
					movedDraft.attachments,
					movedDraft.quote,
				);
				if (cancelled) return;
				const pendingQuote = getChatQuote();
				hydratedBaseline.current = movedDraft;
				setDraft(movedDraft.text);
				setSelectedSkill(movedDraft.skill);
				setDraftAttachments(movedDraft.attachments);
				if (!pendingQuote) setQuote(movedDraft.quote);
				hydratedFor.current = sessionId;
				setHydrating(false);
			})();

			activeTransferRef.current = transferTask;
			void transferTask;
			return () => {
				cancelled = true;
			};
		}

		void waitForPreviousTransfer
			.then(() => (cancelled ? null : loadDraft(sessionId)))
			.then((loaded) => {
				if (cancelled) return;
				const text = loaded?.text ?? "";
				const skill = skillOfDraft(loaded);
				const attachments = loaded?.attachments ?? [];
				const loadedQuote = loaded?.quote ?? null;
				const pendingQuote = getChatQuote();
				hydratedBaseline.current = { text, skill, attachments, quote: loadedQuote };
				setDraft(text);
				setSelectedSkill(skill);
				setDraftAttachments(attachments);
				if (!pendingQuote) setQuote(loadedQuote);
				hydratedFor.current = sessionId;
				setHydrating(false);
			});
		return () => {
			cancelled = true;
		};
	}, [sessionId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: debounced persist of the draft
	useEffect(() => {
		if (!sessionId) return;
		if (hydratedFor.current !== sessionId) return;
		const base = hydratedBaseline.current;
		if (
			base &&
			base.text === draft &&
			isSameSkill(base.skill, selectedSkill) &&
			areQuotesEqual(base.quote, quote) &&
			areDraftAttachmentsEqual(base.attachments, draftAttachments)
		)
			return;
		hydratedBaseline.current = null;
		if (sendingRef.current) return;

		dirtyRef.current = true;
		if (saveTimer.current) clearTimeout(saveTimer.current);
		saveTimer.current = setTimeout(() => {
			saveTimer.current = null;
			saveSnapshot(sessionId);
		}, 400);
		return () => {
			if (saveTimer.current) clearTimeout(saveTimer.current);
		};
	}, [draft, selectedSkill, sessionId, draftAttachments, quote]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: flush active session's pending draft on unmount
	useEffect(() => {
		return () => {
			const sid = latestSessionIdRef.current;
			if (!sid) return;
			if (saveTimer.current) {
				clearTimeout(saveTimer.current);
				saveTimer.current = null;
			}
			if (dirtyRef.current) saveSnapshot(sid);
		};
	}, []);

	return {
		draft,
		setDraft,
		selectedSkill,
		setSelectedSkill,
		draftAttachments,
		setDraftAttachments,
		hydrating,
		flushDraft,
		persistDraft,
		clearOnSend,
		clearDraft,
		readDraft,
		restoreBaseline,
	};
};
