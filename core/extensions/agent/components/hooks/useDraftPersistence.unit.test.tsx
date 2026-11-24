import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { serve } from "../testUtils/fakeServer";
import type { AgentDraftSnapshot, SelectedSkill } from "../types/chat";
import { useDraftPersistence } from "./useDraftPersistence";

const LOAD = "/api/agent/session/draft";
const SAVE = "/api/agent/session/saveDraft";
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
