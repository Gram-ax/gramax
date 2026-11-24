import { renderHook, waitFor } from "@testing-library/react";
import type { SessionStatePayload } from "../types/chat";
import { useAgentPollTick } from "./useAgentPollTick";

jest.mock("../store/AgentStore", () => ({ getSessions: () => [] }));

const pollWith = (state: SessionStatePayload | null) => {
	const fetchSessionState = jest.fn(async () => state);
	const startPolling = jest.fn();
	renderHook(() =>
		useAgentPollTick({
			sessionId: "chat",
			sessionLoading: false,
			openCatalogName: null,
			openItemPath: null,
			fetchSessionState,
			flushAndRefresh: jest.fn(),
			startPolling,
			stopPolling: jest.fn(),
		}),
	);
	return { fetchSessionState, startPolling };
};

describe("useAgentPollTick", () => {
	test("a session the server no longer holds is not polled", async () => {
		const { fetchSessionState, startPolling } = pollWith({ id: "chat", error: "session_not_found" });

		await waitFor(() => expect(fetchSessionState).toHaveBeenCalled());
		await Promise.resolve();

		expect(startPolling).not.toHaveBeenCalled();
	});

	test("a running session is polled", async () => {
		const { startPolling } = pollWith({ id: "chat", processing: true, events: [] });

		await waitFor(() => expect(startPolling).toHaveBeenCalled());
	});
});
