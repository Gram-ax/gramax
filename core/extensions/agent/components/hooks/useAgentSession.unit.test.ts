/** biome-ignore-all lint/style/useNamingConvention: __esModule is the jest default-export mock convention */
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({ getAgentSessionStateUrl: () => ({}) }),
}));
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({ __esModule: true, default: { refresh: jest.fn() } }));
jest.mock("@ext/git/core/Diff/logic/live/liveDiffStore", () => ({ invalidateLiveDiff: jest.fn() }));
jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));
jest.mock("@ext/agent/components/skills/AgentSkillService", () => ({
	__esModule: true,
	default: { setItems: jest.fn() },
}));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("../store/AgentStore", () => ({ getSessions: () => [], upsertSession: jest.fn() }));

import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { ClientCacheZone, clientCache } from "@core-ui/cache/ClientCache";
import type { AgentEvent } from "@ext/agent/core/events";
import { invalidateLiveDiff } from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { renderHook } from "@testing-library/react";
import type { SessionStatePayload } from "../types/chat";
import { useAgentSession } from "./useAgentSession";

const refreshIndex = GitIndexService.refresh as jest.Mock;
const invalidateDiff = invalidateLiveDiff as jest.Mock;
const clearClientCache = jest.spyOn(clientCache, "clear");

const toolResult = (catalogMutated: boolean): AgentEvent =>
	({
		type: "tool_result",
		turnId: "turn",
		ts: 1,
		toolCallId: "call",
		name: "write_catalog_item",
		contentPreview: "",
		fullLength: 0,
		isError: false,
		catalogMutated,
	}) as AgentEvent;

const state = (events: AgentEvent[]): SessionStatePayload => ({ id: "chat", events }) as SessionStatePayload;

const renderSession = () =>
	renderHook(() =>
		useAgentSession({
			sessionId: "chat",
			openCatalogName: "docs",
			openItemPath: "article.md",
			applyEvents: jest.fn(),
			replaceEvents: jest.fn(),
			resetTimeline: jest.fn(),
			stopPolling: jest.fn(),
		}),
	).result;

describe("useAgentSession keeps version-control views current", () => {
	beforeEach(() => {
		refreshIndex.mockClear();
		invalidateDiff.mockClear();
		clearClientCache.mockClear();
	});

	test("a write by the agent refreshes views, the git index, and the live-diff baseline", () => {
		const result = renderSession();

		result.current.applySessionState(state([toolResult(true)]));

		expect(clearClientCache).toHaveBeenCalledWith(ClientCacheZone.ViewRenderData);
		expect(refreshIndex).toHaveBeenCalledTimes(1);
		expect(invalidateDiff).toHaveBeenCalledTimes(1);
	});

	test("a tool that changed nothing leaves them alone", () => {
		const result = renderSession();

		result.current.applySessionState(state([toolResult(false)]));

		expect(clearClientCache).not.toHaveBeenCalled();
		expect(refreshIndex).not.toHaveBeenCalled();
		expect(invalidateDiff).not.toHaveBeenCalled();
	});

	test("an event already applied is not reacted to twice", () => {
		const result = renderSession();
		const events = [toolResult(true)];
		result.current.applySessionState(state(events));
		refreshIndex.mockClear();
		invalidateDiff.mockClear();
		clearClientCache.mockClear();

		result.current.applySessionState(state(events));

		expect(clearClientCache).not.toHaveBeenCalled();
		expect(refreshIndex).not.toHaveBeenCalled();
		expect(invalidateDiff).not.toHaveBeenCalled();
	});
});
