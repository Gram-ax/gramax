import type PageDataContext from "@core/Context/PageDataContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { setAgentChatHealthcheck } from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { clearActiveSessionId, getActiveSessionId, setActiveSessionId } from "@ext/agent/components/store/AgentStore";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import type { RestoredAgentMessage } from "@ext/agent/core/session";
import type { AiAgentModel } from "@ext/agent/llm";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { serve } from "../testUtils/fakeServer";
import type { SelectedSkill } from "../types/chat";
import { useAgentSender } from "./useAgentSender";

const SEND = "/api/agent/message/send";

const model: AiAgentModel = {
	id: "0",
	type: "openai",
	name: "test-model",
	title: "Test model",
	reasoningPick: { available: false },
	protocol: "openai-completions",
};

const apiUrlCreator = new ApiUrlCreator("", "docs");
const pageData = { conf: { basePath: "", enterprise: {}, enterpriseCloud: {} } } as PageDataContext;
const wrapper = ({ children }: { children: ReactElement }) => (
	<PageDataContextService.Provider value={pageData}>
		<ApiUrlCreatorStoreProvider value={apiUrlCreator}>{children}</ApiUrlCreatorStoreProvider>
	</PageDataContextService.Provider>
);

const chatArgs = {
	sessionId: "session-1",
	sessionLoading: false,
	openCatalogName: "docs",
	openItemPath: "intro.md",
	fetchSessionState: async () => null,
	applySessionState: () => [],
	startPolling: () => undefined,
	stopPolling: () => undefined,
	openSession: () => undefined,
};

/** The message as the server receives it: JSON, so a field left `undefined` is a field that is not there. */
const sendWith = async (
	skill: SelectedSkill | null,
	{ draft = "Rewrite the intro", attachments = [] }: { draft?: string; attachments?: StoredAttachment[] } = {},
) => {
	const server = serve({
		"/api/agent/session/draft": () => null,
		"/api/agent/session/saveDraft": () => ({ ok: true }),
		[SEND]: () => ({ sessionId: "session-1" }),
	});
	const appendError = jest.fn();
	const chat = renderHook(() => useAgentSender({ ...chatArgs, appendError }), { wrapper });
	await waitFor(() => expect(chat.result.current.hydrating).toBe(false));

	act(() => {
		chat.result.current.setDraft(draft);
		chat.result.current.setSelectedSkill(skill);
		chat.result.current.setAttachments(attachments);
	});
	await act(() => chat.result.current.send());

	expect(appendError).not.toHaveBeenCalled();
	expect(server.unrouted).toEqual([]);
	expect(server.to(SEND)).toHaveLength(1);
	return server.to(SEND)[0].body as Record<string, unknown>;
};

beforeEach(() => act(() => setAgentChatHealthcheck({ status: "available", models: [model] })));

test("opens the new chat returned by a queue move without submitting the source draft", async () => {
	const movedSession = { id: "session-2", title: "Queued message", processing: true };
	const server = serve({
		"/api/agent/session/draft": () => null,
		"/api/agent/session/saveDraft": () => ({ ok: true }),
		[SEND]: () => ({ sessionId: movedSession.id, movedSession }),
	});
	const openSession = jest.fn();
	const previousSessionId = getActiveSessionId();
	act(() => setActiveSessionId(chatArgs.sessionId));
	try {
		const { result } = renderHook(() => useAgentSender({ ...chatArgs, appendError: jest.fn(), openSession }), {
			wrapper,
		});
		await waitFor(() => expect(result.current.hydrating).toBe(false));
		act(() => result.current.setDraft("Keep this draft"));

		await act(() => result.current.openQueuedInNewChat("queued-1"));

		expect(server.to(SEND)).toHaveLength(1);
		expect(server.to(SEND)[0].body).toMatchObject({ sessionId: chatArgs.sessionId, queuedMessageId: "queued-1" });
		expect(openSession).toHaveBeenCalledWith(movedSession, true);
		expect(result.current.draft).toBe("Keep this draft");
	} finally {
		act(() => (previousSessionId ? setActiveSessionId(previousSessionId) : clearActiveSessionId()));
	}
});

test("restores cancelled queue messages to the original chat after switching chats", async () => {
	const attachment: StoredAttachment = {
		originalFilename: "notes.md",
		storagePath: "sessions/session-1/files/notes.md",
		size: 1,
		mime: "text/markdown",
	};
	let finishCancel!: (response: { restored: RestoredAgentMessage[] }) => void;
	const cancelResponse = new Promise<{ restored: RestoredAgentMessage[] }>((resolve) => {
		finishCancel = resolve;
	});
	const cancelUrl = "/api/agent/session/cancel";
	const saveDraftUrl = "/api/agent/session/saveDraft";
	const server = serve({
		"/api/agent/session/draft": ({ query }) => ({
			text: query.sessionId === "session-1" ? "Original draft" : "Other draft",
		}),
		[saveDraftUrl]: () => ({ ok: true }),
		[cancelUrl]: () => cancelResponse,
	});
	const previousSessionId = getActiveSessionId();
	act(() => setActiveSessionId(chatArgs.sessionId));
	try {
		const fetchSessionState = jest.fn(chatArgs.fetchSessionState);
		const chat = renderHook(
			({ sessionId }) => useAgentSender({ ...chatArgs, sessionId, appendError: jest.fn(), fetchSessionState }),
			{ initialProps: { sessionId: chatArgs.sessionId }, wrapper },
		);
		await waitFor(() => expect(chat.result.current.draft).toBe("Original draft"));

		let cancelled!: Promise<void>;
		act(() => {
			cancelled = chat.result.current.cancel();
		});
		await waitFor(() => expect(server.to(cancelUrl)).toHaveLength(1));
		act(() => setActiveSessionId("session-2"));
		chat.rerender({ sessionId: "session-2" });
		await waitFor(() => expect(chat.result.current.draft).toBe("Other draft"));
		fetchSessionState.mockClear();

		await act(async () => {
			finishCancel({ restored: [{ text: "Queued", attachments: [attachment] }] });
			await cancelled;
		});

		expect(chat.result.current.draft).toBe("Other draft");
		expect(chat.result.current.attachments).toEqual([]);
		expect(fetchSessionState).not.toHaveBeenCalled();
		expect(server.to(saveDraftUrl).map(({ body }) => body)).toMatchObject([
			{ sessionId: chatArgs.sessionId, draft: { text: "Queued\n\nOriginal draft", attachments: [attachment] } },
		]);
	} finally {
		act(() => (previousSessionId ? setActiveSessionId(previousSessionId) : clearActiveSessionId()));
	}
});

test.each([
	{ text: "Please review. The intro needs editing.", staleFlag: false, expected: true },
	{ text: "The intro", staleFlag: true, expected: false },
	{ text: "", staleFlag: true, expected: false },
])(
	"uses the outgoing text to determine whether it contains the transcript ($text)",
	async ({ text, staleFlag, expected }) => {
		const voice: StoredAttachment = {
			originalFilename: "voice-message.webm",
			storagePath: "sessions/session-1/files/v1/voice-message.webm",
			size: 1,
			mime: "audio/webm",
			voice: { transcript: "The intro needs editing.", transcriptInMessage: staleFlag, peaks: [1], duration: 3 },
		};
		const message = await sendWith(null, { draft: text, attachments: [voice] });

		expect(message).toMatchObject({ text, attachments: [{ voice: { transcriptInMessage: expected } }] });
	},
);

describe("a message sent with a skill attached", () => {
	test("names a workspace skill by its article and the workspace as its home", async () => {
		const message = await sendWith({ name: "Release note", workspaceId: "release-note" });

		expect(message).toMatchObject({
			text: "Rewrite the intro",
			useSkill: "Release note",
			useSkillWorkspaceId: "release-note",
		});
	});

	test("names no home for a catalog skill, so the server takes it from the open catalog as before", async () => {
		const message = await sendWith({ name: "Release note" });

		expect(message).toMatchObject({ text: "Rewrite the intro", useSkill: "Release note" });
		expect(message).not.toHaveProperty("useSkillWorkspaceId");
	});

	test("names neither a skill nor its home when none is attached", async () => {
		const message = await sendWith(null);

		expect(message).not.toHaveProperty("useSkill");
		expect(message).not.toHaveProperty("useSkillWorkspaceId");
	});
});

describe("a message sent with an attachment", () => {
	test("sends the attachment without text", async () => {
		const attachment: StoredAttachment = {
			originalFilename: "notes.md",
			storagePath: "sessions/session-1/files/notes.md",
			size: 1,
			mime: "text/markdown",
		};

		const message = await sendWith(null, { draft: "", attachments: [attachment] });

		expect(message).toMatchObject({ text: "", attachments: [attachment] });
	});
});

describe("sending while the agent processes the queue", () => {
	test("accepts a follow-up after the first send is accepted", async () => {
		let processing = false;
		const server = serve({
			"/api/agent/session/draft": () => null,
			"/api/agent/session/saveDraft": () => ({ ok: true }),
			[SEND]: () => {
				processing = true;
				return { sessionId: chatArgs.sessionId };
			},
		});
		const { result } = renderHook(
			() =>
				useAgentSender({
					...chatArgs,
					appendError: jest.fn(),
					fetchSessionState: async () => ({ id: chatArgs.sessionId, events: [], processing }),
				}),
			{ wrapper },
		);
		await waitFor(() => expect(result.current.hydrating).toBe(false));
		act(() => result.current.setDraft("Rewrite the intro"));
		await act(() => result.current.send());
		expect(result.current.sending).toBe(true);
		act(() => result.current.setDraft("Keep the examples"));
		await act(() => result.current.send(true));

		expect(server.to(SEND).map(({ body }) => body)).toMatchObject([
			{ text: "Rewrite the intro" },
			{ text: "Keep the examples", steer: true },
		]);
	});

	test("restores the draft and clears sending when a send fails and state is unavailable", async () => {
		serve({
			"/api/agent/session/draft": () => null,
			"/api/agent/session/saveDraft": () => ({ ok: true }),
			[SEND]: () => ({ error: "session_not_found" }),
		});
		const appendError = jest.fn();
		const { result } = renderHook(() => useAgentSender({ ...chatArgs, appendError }), { wrapper });
		await waitFor(() => expect(result.current.hydrating).toBe(false));
		act(() => result.current.setDraft("Rewrite the intro"));
		await act(() => result.current.send());

		expect(appendError).toHaveBeenCalledWith(expect.anything(), "send");
		expect(result.current.draft).toBe("Rewrite the intro");
		expect(result.current.sending).toBe(false);
	});
});
