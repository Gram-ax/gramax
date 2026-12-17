import Path from "@core/FileProvider/Path/Path";
import { AgentSession } from "@ext/agent/core/session";
import sessionState from "./state";

const args = { ctx: null, sessionId: "gone", openCatalogName: null, openItemPath: null };

const mockAppWithCatalog = () => {
	const getCatalogNav = jest.fn().mockResolvedValue([]);
	const catalog = {
		basePath: new Path("cat"),
		customProviders: { agentResourcesProvider: { getItems: jest.fn().mockResolvedValue([]) } },
	};
	const session = new AgentSession("s1", "");
	session.catalogMutated = true;
	Reflect.set(sessionState, "_app", {
		agentManager: { sessions: { get: () => session, resolveBrowserAllowed: () => false } },
		wm: { current: () => ({ getContextlessCatalog: async () => catalog }) },
		sitePresenterFactory: { fromContext: () => ({ getCatalogNav }) },
	});
	return getCatalogNav;
};

describe("agent/session/state", () => {
	test("a session the server no longer holds is answered, not thrown", async () => {
		Reflect.set(sessionState, "_app", { agentManager: { sessions: { get: () => undefined } } });

		await expect(sessionState.do(args)).resolves.toEqual({ id: "gone", error: "session_not_found" });
	});

	test("builds the navigation with the open item path joined to the catalog base path", async () => {
		const getCatalogNav = mockAppWithCatalog();

		await sessionState.do({ ...args, sessionId: "s1", openCatalogName: "cat", openItemPath: "docs/a.md" });

		expect(getCatalogNav).toHaveBeenCalledWith(expect.anything(), "cat/docs/a.md");
	});

	test("builds the navigation without a current item when no item is open", async () => {
		const getCatalogNav = mockAppWithCatalog();

		await sessionState.do({ ...args, sessionId: "s1", openCatalogName: "cat", openItemPath: null });

		expect(getCatalogNav).toHaveBeenCalledWith(expect.anything(), "");
	});

	test("a returned state keeps the usage it was read with", async () => {
		const session = new AgentSession("live", "");
		Reflect.set(sessionState, "_app", {
			agentManager: { sessions: { get: () => session, resolveBrowserAllowed: () => false } },
		});

		const before = await sessionState.do({ ...args, sessionId: "live" });
		session.updateUsage(20_000, 20_000, 0, 0, 100_000);
		const after = await sessionState.do({ ...args, sessionId: "live" });

		expect(before).toMatchObject({ usage: { contextTokensUsed: 0, contextUsagePercent: 0 } });
		expect(after).toMatchObject({ usage: { contextTokensUsed: 20_000, contextUsagePercent: 20 } });
	});

	test("a returned state keeps the events it was read with", async () => {
		const session = new AgentSession("live", "");
		Reflect.set(sessionState, "_app", {
			agentManager: { sessions: { get: () => session, resolveBrowserAllowed: () => false } },
		});

		const before = await sessionState.do({ ...args, sessionId: "live" });
		session.events.push({ type: "turn_finished", turnId: "t", ts: 1, status: "completed" });
		const after = await sessionState.do({ ...args, sessionId: "live" });

		expect(before).toMatchObject({ events: [] });
		expect(after).toMatchObject({ events: [{ type: "turn_finished" }] });
	});

	test("the returned queue leaves out the endpoint and request context", async () => {
		const session = new AgentSession("live", "");
		session.queue.push({
			id: "queued-1",
			text: "later",
			attachments: [],
			llmClient: { adapter: { endpoint: { apiKey: "secret" } } } as never,
			ctx: {} as never,
			commands: {} as never,
			pushed: false,
			ts: 1,
		});
		Reflect.set(sessionState, "_app", {
			agentManager: { sessions: { get: () => session, resolveBrowserAllowed: () => false } },
		});

		const state = await sessionState.do({ ...args, sessionId: "live" });

		expect(state).toMatchObject({
			queue: [{ id: "queued-1", text: "later", attachments: [], pushed: false, ts: 1 }],
		});
		const [queued] = "queue" in state ? state.queue : [];
		expect(Object.keys(queued).sort()).toEqual(["attachments", "id", "pushed", "quote", "text", "ts"]);
	});
});
