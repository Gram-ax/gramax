import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useApi, useDeferApi } from "@core-ui/hooks/useApi";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import type { AgentQuote } from "@ext/agent/core/events";
import { useCallback, useEffect, useRef, useState } from "react";
import { setQuote, useChatQuote } from "../store/ChatStore";
import type { AgentDraftSnapshot, AgentDraftType, SelectedSkill } from "../types/chat";
import { draftFieldsOfSkill, isSameSkill, skillOfDraft } from "../utils/selectedSkill";

const LOAD_DRAFT_OPTS = { method: Method.GET, mime: MimeTypes.json, consumeError: true } as const;
const SAVE_DRAFT_OPTS = { method: Method.POST, mime: MimeTypes.json, consumeError: true } as const;

const areDraftAttachmentsEqual = (a: StoredAttachment[], b: StoredAttachment[]): boolean =>
	a.length === b.length && a.every((left, index) => left.storagePath === b[index].storagePath);

export const useDraftPersistence = (sessionId: string | null, sendingRef: { current: boolean }) => {
	const [draft, setDraft] = useState("");
	const [selectedSkill, setSelectedSkill] = useState<SelectedSkill | null>(null);
	const [draftAttachments, setDraftAttachments] = useState<StoredAttachment[]>([]);
	const [hydrating, setHydrating] = useState(false);
	const quote = useChatQuote();

	const { call: callLoadDraft, reset: resetLoadDraft } = useApi<AgentDraftSnapshot | null>({
		url: (api) => api.getAgentSessionDraftUrl(sessionId),
		opts: LOAD_DRAFT_OPTS,
	});
	const { call: callSaveDraft } = useDeferApi<{ ok: true }>({
		url: (api) => api.getAgentSessionSaveDraftUrl(),
		opts: SAVE_DRAFT_OPTS,
	});
	const { call: callClearDraft } = useDeferApi<{ ok: true }>({
		url: (api) => api.getAgentSessionSaveDraftUrl(),
		opts: SAVE_DRAFT_OPTS,
	});

	const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const hydratedFor = useRef<string | null>(null);
	const hydratedBaseline = useRef<AgentDraftType | null>(null);
	const dirtyRef = useRef(false);

	const draftRef = useRef(draft);
	draftRef.current = draft;
	const selectedSkillRef = useRef(selectedSkill);
	selectedSkillRef.current = selectedSkill;
	const draftAttachmentsRef = useRef(draftAttachments);
	draftAttachmentsRef.current = draftAttachments;
	const quoteRef = useRef(quote);
	quoteRef.current = quote;

	const persistDraft = useCallback(
		(
			sid: string,
			text: string,
			skill: SelectedSkill | null,
			attachments: StoredAttachment[] = [],
			quote: AgentQuote | null = null,
		) => {
			const snapshot: AgentDraftSnapshot = {
				text,
				...draftFieldsOfSkill(skill),
				updatedAt: Date.now(),
				attachments,
				quote,
			};
			void callSaveDraft({ opts: { body: JSON.stringify({ sessionId: sid, draft: snapshot }) } });
		},
		[callSaveDraft],
	);

	const saveSnapshot = useCallback(
		(sid: string) => {
			dirtyRef.current = false;
			persistDraft(
				sid,
				draftRef.current,
				selectedSkillRef.current,
				draftAttachmentsRef.current,
				quoteRef.current,
			);
		},
		[persistDraft],
	);

	const flushDraft = useCallback(() => {
		if (saveTimer.current) clearTimeout(saveTimer.current);
		saveTimer.current = null;
		dirtyRef.current = false;
	}, []);

	const clearOnSend = useCallback(
		(sid: string, skill: SelectedSkill | null) => {
			void callClearDraft({
				opts: {
					body: JSON.stringify({
						sessionId: sid,
						draft: {
							text: "",
							...draftFieldsOfSkill(skill),
							updatedAt: Date.now(),
							attachments: [],
							quote: null,
						},
					}),
				},
			});
		},
		[callClearDraft],
	);

	const restoreBaseline = useCallback(
		(text: string, skill: SelectedSkill | null, attachments: StoredAttachment[], quote: AgentQuote | null) => {
			hydratedBaseline.current = { text, skill, attachments, quote };
		},
		[],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset + hydrate on session change
	useEffect(() => {
		if (!sessionId) return;

		hydratedFor.current = null;
		hydratedBaseline.current = null;
		setHydrating(true);
		setDraft("");
		setSelectedSkill(null);
		setDraftAttachments([]);
		setQuote(null);

		let cancelled = false;
		resetLoadDraft();
		void Promise.resolve(callLoadDraft()).then((loaded) => {
			if (cancelled) return;
			const text = loaded?.text ?? "";
			const skill = skillOfDraft(loaded);
			const attachments = loaded?.attachments ?? [];
			const loadedQuote = loaded?.quote ?? null;
			hydratedBaseline.current = { text, skill, attachments, quote: loadedQuote };
			setDraft(text);
			setSelectedSkill(skill);
			setDraftAttachments(attachments);
			setQuote(loadedQuote);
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
			base.quote === quote &&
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

	// biome-ignore lint/correctness/useExhaustiveDependencies: flush previous session's pending draft
	useEffect(() => {
		const sid = sessionId;
		return () => {
			if (!sid) return;
			if (saveTimer.current) {
				clearTimeout(saveTimer.current);
				saveTimer.current = null;
			}
			if (dirtyRef.current) saveSnapshot(sid);
		};
	}, [sessionId]);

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
		restoreBaseline,
	};
};
