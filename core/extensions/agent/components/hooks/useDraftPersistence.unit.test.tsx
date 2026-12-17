import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import type { AgentQuote } from "@ext/agent/core/events";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { getChatQuote, setQuote } from "../store/ChatStore";
import { serve } from "../testUtils/fakeServer";
import type { AgentDraftSnapshot, SelectedSkill } from "../types/chat";
import { useDraftPersistence } from "./useDraftPersistence";

const LOAD = "/api/agent/session/draft";
const SAVE = "/api/agent/session/saveDraft";
const MOVE_ATTACHMENTS = "/api/agent/session/moveAttachments";
const SAVE_DEBOUNCE_MS = 400;

const workspaceSkill: SelectedSkill = { name: "Company style", workspaceId: "company-style" };
const catalogSkill: SelectedSkill = { name: "Company style" };

const apiUrlCreator = new ApiUrlCreator("", "docs");
const wrapper = ({ children }: { children: ReactElement }) => (
	<ApiUrlCreatorStoreProvider value={apiUrlCreator}>{children}</ApiUrlCreatorStoreProvider>
);

type SaveBody = { sessionId: string; draft: AgentDraftSnapshot };

/** A server that keeps the drafts it is sent, the way the real one does between two page loads. */
const serveDrafts = (drafts: Record<string, Partial<AgentDraftSnapshot>> = {}) => {
	const server = serve({
		[LOAD]: ({ query }) => drafts[query.sessionId] ?? null,
		[SAVE]: ({ body }) => {
			const { sessionId, draft } = body as SaveBody;
			drafts[sessionId] = draft;
			return { ok: true };
		},
	});
	return { server, saved: () => server.to(SAVE).map((request) => (request.body as SaveBody).draft) };
};

const openChat = async (sessionId = "session-1") => {
	const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }), { wrapper });
	await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
	return chat;
};

const choose = (chat: Awaited<ReturnType<typeof openChat>>, skill: SelectedSkill | null) =>
	act(() => chat.result.current.setSelectedSkill(skill));

const pastTheSaveDelay = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, SAVE_DEBOUNCE_MS + 300));
	});

describe("the skill attached in the chat draft", () => {
	test("is restored as a workspace skill from a draft that names its article", async () => {
		serveDrafts({
			"session-1": {
				text: "Rewrite the intro",
				selectedSkillName: "Company style",
				selectedSkillWorkspaceId: "company-style",
				updatedAt: 1,
			},
		});

		const chat = await openChat();

		expect(chat.result.current.selectedSkill).toStrictEqual(workspaceSkill);
		expect(chat.result.current.draft).toBe("Rewrite the intro");
	});

	test("is restored as a catalog skill from a draft that names no article", async () => {
		serveDrafts({ "session-1": { text: "", selectedSkillName: "Company style", updatedAt: 1 } });

		const chat = await openChat();

		expect(chat.result.current.selectedSkill).toStrictEqual(catalogSkill);
	});

	test("is saved with the id of its article when a workspace skill is chosen", async () => {
		const { server, saved } = serveDrafts();
		const chat = await openChat();

		choose(chat, workspaceSkill);

		await waitFor(() => expect(saved()).toHaveLength(1));
		expect(server.to(SAVE)[0].body).toMatchObject({ sessionId: "session-1" });
		expect(saved()[0]).toMatchObject({
			text: "",
			selectedSkillName: "Company style",
			selectedSkillWorkspaceId: "company-style",
		});
	});

	test("is saved by its name alone when a catalog skill is chosen", async () => {
		const { saved } = serveDrafts();
		const chat = await openChat();

		choose(chat, catalogSkill);

		await waitFor(() => expect(saved()).toHaveLength(1));
		expect(saved()[0].selectedSkillName).toBe("Company style");
		expect(saved()[0]).not.toHaveProperty("selectedSkillWorkspaceId");
	});

	test("drops the article id from the draft when the workspace skill is swapped for its catalog namesake", async () => {
		const { saved } = serveDrafts({
			"session-1": {
				text: "",
				selectedSkillName: "Company style",
				selectedSkillWorkspaceId: "company-style",
				updatedAt: 1,
			},
		});
		const chat = await openChat();

		choose(chat, catalogSkill);

		await waitFor(() => expect(saved()).toHaveLength(1));
		expect(saved()[0].selectedSkillName).toBe("Company style");
		expect(saved()[0]).not.toHaveProperty("selectedSkillWorkspaceId");
	});

	test("comes back as the same workspace skill after the page is reloaded", async () => {
		const { saved } = serveDrafts();
		const beforeReload = await openChat();
		choose(beforeReload, workspaceSkill);
		await waitFor(() => expect(saved()).toHaveLength(1));
		beforeReload.unmount();

		const afterReload = await openChat();

		expect(afterReload.result.current.selectedSkill).toStrictEqual(workspaceSkill);
	});

	test("is not saved again when the restored workspace skill is chosen anew", async () => {
		const { saved } = serveDrafts({
			"session-1": {
				text: "",
				selectedSkillName: "Company style",
				selectedSkillWorkspaceId: "company-style",
				updatedAt: 1,
			},
		});
		const chat = await openChat();

		choose(chat, { ...workspaceSkill });
		await pastTheSaveDelay();

		expect(saved()).toEqual([]);
	});

	test("stays in the draft that is cleared when the message is sent", async () => {
		const { saved } = serveDrafts();
		const chat = await openChat();

		act(() => chat.result.current.clearOnSend("session-1", workspaceSkill));

		await waitFor(() => expect(saved()).toHaveLength(1));
		expect(saved()[0]).toMatchObject({
			text: "",
			selectedSkillName: "Company style",
			selectedSkillWorkspaceId: "company-style",
		});
	});
});

describe("the quote attached in the chat draft", () => {
	const articleQuote: AgentQuote = { text: "Quoted from article", catalogName: "docs", itemPath: "intro.md" };
	const chatQuote: AgentQuote = { text: "Quoted from chat" };

	beforeEach(() => {
		setQuote(null);
	});

	test("is saved and restored when switching to another chat and back", async () => {
		const { saved } = serveDrafts();
		let sessionId = "session-1";
		const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }), { wrapper });
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));

		act(() => setQuote(articleQuote));

		sessionId = "session-2";
		chat.rerender();
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(getChatQuote()).toBeNull();
		expect(saved()).toHaveLength(1);
		expect(saved()[0]).toMatchObject({ text: "", quote: articleQuote });

		sessionId = "session-1";
		chat.rerender();
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(getChatQuote()).toStrictEqual(articleQuote);
	});

	test("is saved when quoted from agent chat without message text", async () => {
		const { saved } = serveDrafts();
		const chat = await openChat();

		act(() => setQuote(chatQuote));

		await waitFor(() => expect(saved()).toHaveLength(1));
		expect(saved()[0]).toMatchObject({ text: "", quote: chatQuote });
		chat.unmount();

		const reopened = await openChat();
		expect(getChatQuote()).toStrictEqual(chatQuote);
		reopened.unmount();
	});

	test("is not overwritten when set while the session draft is still hydrating", async () => {
		let resolveLoad!: (value: AgentDraftSnapshot | null) => void;
		const server = serve({
			[LOAD]: () =>
				new Promise<AgentDraftSnapshot | null>((resolve) => {
					resolveLoad = resolve;
				}),
			[SAVE]: () => ({ ok: true }),
		});

		const chat = renderHook(() => useDraftPersistence("session-1", { current: false }), { wrapper });
		await waitFor(() => expect(resolveLoad).toBeDefined());

		act(() => setQuote(articleQuote));
		act(() => resolveLoad(null));

		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(getChatQuote()).toStrictEqual(articleQuote);
		await waitFor(() => expect(server.to(SAVE)).toHaveLength(1));
		expect((server.to(SAVE)[0].body as SaveBody).draft).toMatchObject({ quote: articleQuote });
	});
});

describe("transferring a draft when switching to a new chat", () => {
	const fileAttachment: StoredAttachment = {
		originalFilename: "notes.txt",
		storagePath: "sessions/old-1/files/abc/notes.txt",
		size: 12,
		mime: "text/plain",
	};
	const voiceAttachment: StoredAttachment = {
		originalFilename: "voice.webm",
		storagePath: "sessions/old-1/files/def/voice.webm",
		size: 100,
		mime: "audio/webm",
		voice: { transcript: "say hi", transcriptInMessage: false, peaks: [0.3, 0.8], duration: 4 },
	};
	const articleQuote: AgentQuote = { text: "Quoted text", catalogName: "docs", itemPath: "page.md" };

	beforeEach(() => {
		setQuote(null);
	});

	test("moves text, attachments, voice message, quote, and skill from an old chat into a new chat and clears the old draft", async () => {
		const drafts: Record<string, Partial<AgentDraftSnapshot>> = {};
		const server = serve({
			[LOAD]: ({ query }) => drafts[query.sessionId] ?? null,
			[SAVE]: ({ body }) => {
				const { sessionId, draft } = body as SaveBody;
				drafts[sessionId] = draft;
				return { ok: true };
			},
			[MOVE_ATTACHMENTS]: ({ body }) => {
				const { fromSessionId, toSessionId, attachments } = body as {
					fromSessionId: string;
					toSessionId: string;
					attachments: StoredAttachment[];
				};
				return {
					attachments: attachments.map((attachment) => ({
						...attachment,
						storagePath: attachment.storagePath.replace(
							`sessions/${fromSessionId}/`,
							`sessions/${toSessionId}/`,
						),
					})),
				};
			},
		});

		let sessionId = "old-1";
		const consumeDraftTransfer = jest.fn((fromId: string, toId: string) => fromId === "old-1" && toId === "new-1");
		const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }, consumeDraftTransfer), {
			wrapper,
		});
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));

		act(() => {
			chat.result.current.setDraft("Draft text");
			chat.result.current.setSelectedSkill(workspaceSkill);
			chat.result.current.setDraftAttachments([fileAttachment, voiceAttachment]);
			setQuote(articleQuote);
		});

		sessionId = "new-1";
		chat.rerender();

		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(chat.result.current.draft).toBe("Draft text");
		expect(chat.result.current.selectedSkill).toStrictEqual(workspaceSkill);
		expect(getChatQuote()).toStrictEqual(articleQuote);
		expect(chat.result.current.draftAttachments).toStrictEqual([
			{ ...fileAttachment, storagePath: "sessions/new-1/files/abc/notes.txt" },
			{ ...voiceAttachment, storagePath: "sessions/new-1/files/def/voice.webm" },
		]);
		expect(server.to(MOVE_ATTACHMENTS)).toHaveLength(1);
		expect(drafts["old-1"]).toMatchObject({
			text: "",
			selectedSkillName: null,
			attachments: [],
			quote: null,
		});
		expect(drafts["new-1"]).toMatchObject({
			text: "Draft text",
			selectedSkillName: "Company style",
			selectedSkillWorkspaceId: "company-style",
			quote: articleQuote,
		});
	});

	test("does not transfer draft when transfer is not requested (e.g. after deleting a session)", async () => {
		serveDrafts();
		let sessionId = "new-1";
		const consumeDraftTransfer = jest.fn(() => false);
		const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }, consumeDraftTransfer), {
			wrapper,
		});
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));

		act(() => {
			chat.result.current.setDraft("Stay in new-1");
			setQuote(articleQuote);
		});

		sessionId = "old-1";
		chat.rerender();

		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(chat.result.current.draft).toBe("");
		expect(getChatQuote()).toBeNull();
	});

	test("merges drafts when both source and target sessions have non-empty drafts", async () => {
		const existingAttachment: StoredAttachment = {
			originalFilename: "existing.txt",
			storagePath: "sessions/new-1/files/xyz/existing.txt",
			size: 8,
			mime: "text/plain",
		};
		const drafts: Record<string, Partial<AgentDraftSnapshot>> = {
			"new-1": {
				text: "Existing text",
				selectedSkillName: "Company style",
				updatedAt: 1,
				attachments: [existingAttachment],
				quote: { text: "Existing quote" },
			},
		};
		serve({
			[LOAD]: ({ query }) => drafts[query.sessionId] ?? null,
			[SAVE]: ({ body }) => {
				const { sessionId, draft } = body as SaveBody;
				drafts[sessionId] = draft;
				return { ok: true };
			},
			[MOVE_ATTACHMENTS]: ({ body }) => {
				const { fromSessionId, toSessionId, attachments } = body as {
					fromSessionId: string;
					toSessionId: string;
					attachments: StoredAttachment[];
				};
				return {
					attachments: attachments.map((attachment) => ({
						...attachment,
						storagePath: attachment.storagePath.replace(
							`sessions/${fromSessionId}/`,
							`sessions/${toSessionId}/`,
						),
					})),
				};
			},
		});

		let sessionId = "old-1";
		const consumeDraftTransfer = jest.fn((fromId: string, toId: string) => fromId === "old-1" && toId === "new-1");
		const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }, consumeDraftTransfer), {
			wrapper,
		});
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));

		act(() => {
			chat.result.current.setDraft("Moved text");
			chat.result.current.setSelectedSkill(workspaceSkill);
			chat.result.current.setDraftAttachments([fileAttachment]);
			setQuote(articleQuote);
		});

		sessionId = "new-1";
		chat.rerender();

		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(chat.result.current.draft).toBe("Existing text\n\nMoved text");
		expect(chat.result.current.selectedSkill).toStrictEqual(workspaceSkill);
		expect(getChatQuote()).toStrictEqual(articleQuote);
		expect(chat.result.current.draftAttachments).toStrictEqual([
			existingAttachment,
			{ ...fileAttachment, storagePath: "sessions/new-1/files/abc/notes.txt" },
		]);
	});

	test("keeps attachments in the source draft if moving attachments fails", async () => {
		const drafts: Record<string, Partial<AgentDraftSnapshot>> = {};
		serve({
			[LOAD]: ({ query }) => drafts[query.sessionId] ?? null,
			[SAVE]: ({ body }) => {
				const { sessionId, draft } = body as SaveBody;
				drafts[sessionId] = draft;
				return { ok: true };
			},
			[MOVE_ATTACHMENTS]: () => {
				throw new Error("network error");
			},
		});

		let sessionId = "old-1";
		const consumeDraftTransfer = jest.fn((fromId: string, toId: string) => fromId === "old-1" && toId === "new-1");
		const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }, consumeDraftTransfer), {
			wrapper,
		});
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));

		act(() => {
			chat.result.current.setDraft("Moved text");
			chat.result.current.setDraftAttachments([fileAttachment]);
		});

		sessionId = "new-1";
		chat.rerender();

		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(chat.result.current.draft).toBe("Moved text");
		expect(chat.result.current.draftAttachments).toEqual([]);
		expect(drafts["old-1"]).toMatchObject({ text: "", attachments: [fileAttachment] });
	});

	test("keeps only failed attachments in the source draft on partial move failure", async () => {
		const drafts: Record<string, Partial<AgentDraftSnapshot>> = {};
		const movedFile = { ...fileAttachment, storagePath: "sessions/new-1/files/abc/notes.txt" };
		serve({
			[LOAD]: ({ query }) => drafts[query.sessionId] ?? null,
			[SAVE]: ({ body }) => {
				const { sessionId, draft } = body as SaveBody;
				drafts[sessionId] = draft;
				return { ok: true };
			},
			[MOVE_ATTACHMENTS]: () => ({
				attachments: [movedFile],
				failed: [voiceAttachment],
			}),
		});

		let sessionId = "old-1";
		const consumeDraftTransfer = jest.fn((fromId: string, toId: string) => fromId === "old-1" && toId === "new-1");
		const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }, consumeDraftTransfer), {
			wrapper,
		});
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));

		act(() => {
			chat.result.current.setDraft("Moved text");
			chat.result.current.setDraftAttachments([fileAttachment, voiceAttachment]);
		});

		sessionId = "new-1";
		chat.rerender();

		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(chat.result.current.draftAttachments).toStrictEqual([movedFile]);
		expect(drafts["old-1"]).toMatchObject({ text: "", attachments: [voiceAttachment] });
		expect(drafts["new-1"]).toMatchObject({ text: "Moved text", attachments: [movedFile] });
	});

	test("waits for an in-flight transfer before loading the source session on rapid s1 -> s2 -> s1 switch", async () => {
		const drafts: Record<string, Partial<AgentDraftSnapshot>> = {
			"old-1": {
				text: "Initial",
				selectedSkillName: null,
				updatedAt: 1,
				attachments: [fileAttachment],
				quote: null,
			},
		};
		let resolveMove!: (value: { attachments: StoredAttachment[]; failed: StoredAttachment[] }) => void;
		serve({
			[LOAD]: ({ query }) => drafts[query.sessionId] ?? null,
			[SAVE]: ({ body }) => {
				const { sessionId, draft } = body as SaveBody;
				drafts[sessionId] = draft;
				return { ok: true };
			},
			[MOVE_ATTACHMENTS]: () =>
				new Promise((resolve) => {
					resolveMove = resolve;
				}),
		});

		let sessionId = "old-1";
		const consumeDraftTransfer = jest.fn(() => true);
		const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }, consumeDraftTransfer), {
			wrapper,
		});
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(chat.result.current.draftAttachments).toStrictEqual([fileAttachment]);

		// Switch old-1 -> new-1 (moveAttachments stays in flight)
		sessionId = "new-1";
		chat.rerender();
		await waitFor(() => expect(resolveMove).toBeDefined());

		// Immediately switch back new-1 -> old-1 before moveAttachments finishes
		sessionId = "old-1";
		chat.rerender();

		const movedFile = { ...fileAttachment, storagePath: "sessions/new-1/files/abc/notes.txt" };
		act(() => resolveMove({ attachments: [movedFile], failed: [] }));

		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(chat.result.current.draft).toBe("");
		expect(chat.result.current.draftAttachments).toEqual([]);
		expect(drafts["new-1"]).toMatchObject({ text: "Initial", attachments: [movedFile] });
	});

	test("keeps a quote set before the first sessionId initializes", async () => {
		serveDrafts();
		let sessionId: string | null = null;
		const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }), { wrapper });

		act(() => setQuote(articleQuote));

		sessionId = "session-1";
		chat.rerender();

		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(getChatQuote()).toStrictEqual(articleQuote);
	});

	test("does not overwrite an existing new-chat draft when the old chat draft is empty", async () => {
		serveDrafts({
			"new-1": {
				text: "Already in new chat",
				selectedSkillName: null,
				updatedAt: 1,
				attachments: [],
				quote: articleQuote,
			},
		});
		let sessionId = "old-1";
		const consumeDraftTransfer = jest.fn((fromId: string, toId: string) => fromId === "old-1" && toId === "new-1");
		const chat = renderHook(() => useDraftPersistence(sessionId, { current: false }, consumeDraftTransfer), {
			wrapper,
		});
		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));

		sessionId = "new-1";
		chat.rerender();

		await waitFor(() => expect(chat.result.current.hydrating).toBe(false));
		expect(chat.result.current.draft).toBe("Already in new chat");
		expect(getChatQuote()).toStrictEqual(articleQuote);
	});
});
