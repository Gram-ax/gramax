import type PageDataContext from "@core/Context/PageDataContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { setAgentChatHealthcheck } from "@ext/agent/components/store/AgentChatHealthcheckStore";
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
};

/** The message as the server receives it: JSON, so a field left `undefined` is a field that is not there. */
const sendWith = async (skill: SelectedSkill | null) => {
	const server = serve({
		"/api/agent/session/draft": () => null,
		"/api/agent/session/saveDraft": () => ({ ok: true }),
		[SEND]: () => ({ sessionId: "session-1" }),
	});
	const appendError = jest.fn();
	const chat = renderHook(() => useAgentSender({ ...chatArgs, appendError }), { wrapper });
	await waitFor(() => expect(chat.result.current.hydrating).toBe(false));

	act(() => {
		chat.result.current.setDraft("Rewrite the intro");
		chat.result.current.setSelectedSkill(skill);
	});
	await act(() => chat.result.current.send());

	expect(appendError).not.toHaveBeenCalled();
	expect(server.unrouted).toEqual([]);
	expect(server.to(SEND)).toHaveLength(1);
	return server.to(SEND)[0].body as Record<string, unknown>;
};

beforeEach(() => act(() => setAgentChatHealthcheck({ status: "available", models: [model] })));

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
