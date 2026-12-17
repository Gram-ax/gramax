import { agentLlmConfig } from "../llm/agentLlmConfig";
import type { AgentFileStore } from "./agentFileStore";
import type { AgentEvent } from "./events";
import type { AgentSession } from "./session";
import { AgentSessionStore, parseClientSessionSnapshot } from "./sessionStore";

var mockedMaxStoredSessions: number | null;

jest.mock("./agentConfig", () => ({
	agentConfig: {
		get maxStoredSessions() {
			return mockedMaxStoredSessions;
		},
		maxEphemeralSessions: 1000,
		charsPerTokenEstimate: 3,
		attachmentPrefix: "@attachments",
		resourcePrefix: "@resources",
	},
}));

const fileStore = {
	listDir: jest.fn<Promise<string[]>, [string]>(),
	readJsonFile: jest.fn<Promise<unknown>, [string, unknown]>(),
	writeJsonFile: jest.fn<Promise<void>, [string, unknown]>(),
	deletePath: jest.fn<Promise<void>, [string]>(),
} as unknown as AgentFileStore;

const makeSession = (id: string, ts: number): ReturnType<AgentSession["toSnapshot"]> => ({
	id,
	title: id,
	titleManuallySet: false,
	openCatalogName: null,
	openItemPath: null,
	lastUsedModel: null,
	browserAllowed: null,
	browserAllowedChangedAt: null,
	cancelled: false,
	processing: false,
	lastError: null,
	catalogMutated: false,
	events: [{ type: "user_message", turnId: `turn-${id}`, ts, content: id }],
	usage: {
		totalUsage: 0,
		lastTurnUsage: 0,
		cacheHitTokens: 0,
		cacheMissTokens: 0,
		contextTokensUsed: 0,
		contextWindowTokens: 0,
		contextUsagePercent: 0,
	},
});

describe("applySessionsLimit via load", () => {
	let sessions: AgentSessionStore;

	beforeEach(async () => {
		jest.clearAllMocks();
		mockedMaxStoredSessions = 50;
		fileStore.listDir = jest.fn().mockResolvedValue([]);
		sessions = new AgentSessionStore(fileStore, true);
		await sessions.load();
	});

	test("keeps latest sessions by last activity", async () => {
		mockedMaxStoredSessions = 1;
		fileStore.listDir = jest.fn().mockResolvedValue(["old", "new"]);
		fileStore.readJsonFile = jest.fn().mockImplementation(async (path: string) => {
			if (path.includes("old")) return makeSession("old", 1);
			return makeSession("new", 10);
		});

		await sessions.load();
		const loaded = await sessions.list();

		expect(loaded.map((s) => s.id)).toEqual(["new"]);
		expect(fileStore.deletePath).toHaveBeenCalledWith("sessions/old");
	});

	test("keeps all sessions when limit is null", async () => {
		mockedMaxStoredSessions = null;
		fileStore.listDir = jest.fn().mockResolvedValue(["old", "new"]);
		fileStore.readJsonFile = jest.fn().mockImplementation(async (path: string) => {
			if (path.includes("old")) return makeSession("old", 1);
			return makeSession("new", 10);
		});

		await sessions.load();
		const loaded = await sessions.list();

		expect(loaded.map((s) => s.id).sort()).toEqual(["new", "old"]);
		expect(fileStore.deletePath).not.toHaveBeenCalled();
	});

	test("keeps active session even when older than limit", async () => {
		mockedMaxStoredSessions = 1;
		fileStore.listDir = jest.fn().mockResolvedValue(["old", "new"]);
		fileStore.readJsonFile = jest.fn().mockImplementation(async (path: string) => {
			if (path.includes("old")) return makeSession("old", 1);
			return makeSession("new", 10);
		});

		await sessions.load("old");
		const loaded = await sessions.list();

		expect(loaded.map((s) => s.id).sort()).toEqual(["new", "old"]);
		expect(fileStore.deletePath).not.toHaveBeenCalledWith("sessions/old");
	});
});

describe("restoreFromClient", () => {
	const id = "session-123e4567-e89b-42d3-a456-426614174000";
	const events = makeSession(id, 5).events;

	beforeEach(() => {
		jest.clearAllMocks();
		mockedMaxStoredSessions = null;
	});

	test("rebuilds an ephemeral session from the client snapshot without touching the disk", async () => {
		const sessions = new AgentSessionStore(fileStore, false);

		const session = await sessions.restoreFromClient({ id, title: "title", events });

		expect(sessions.get(id)).toBe(session);
		expect(session?.events).toEqual(events);
		expect(fileStore.writeJsonFile).not.toHaveBeenCalled();
	});

	test("keeps file numbers issued before the restart", async () => {
		const sessions = new AgentSessionStore(fileStore, false);
		const target = {
			kind: "resource",
			catalogName: "docs",
			articleItemPath: "guides/setup",
			resourceName: "Отчёт — итог.txt",
		} as const;
		const withFiles: AgentEvent[] = [
			{
				type: "tool_result",
				turnId: "t1",
				ts: 6,
				toolCallId: "c1",
				name: "read_catalog_item",
				content: "",
				contentPreview: "",
				fullLength: 0,
				isError: false,
				files: [{ handle: "r1", target }],
			},
		];
		const parsed = parseClientSessionSnapshot(id, JSON.parse(JSON.stringify({ events: withFiles })));

		const session = await sessions.restoreFromClient({ id, title: "", events: parsed?.events ?? [] });

		expect(session?.fileHandles.resolve("@resources/r1")).toEqual(target);
	});

	test("numbers attachments a portal client still holds by name", async () => {
		const sessions = new AgentSessionStore(fileStore, false);
		const legacy: AgentEvent[] = [
			{
				type: "user_message",
				turnId: "t1",
				ts: 6,
				content: "",
				attachments: [
					{
						originalFilename: "notes.txt",
						storagePath: `sessions/${id}/attachments/notes.txt`,
						size: 1,
						mime: "text/plain",
					},
				],
			},
		];

		const session = await sessions.restoreFromClient({ id, title: "", events: legacy });

		expect(session?.fileHandles.resolve("@attachments/a1")).toMatchObject({ filename: "notes.txt" });
	});

	test("refuses an id the portal could not have issued", async () => {
		const sessions = new AgentSessionStore(fileStore, false);

		expect(await sessions.restoreFromClient({ id: "session-../../etc", title: "", events })).toBeUndefined();
	});

	test("does not evict a session that is still answering", async () => {
		const sessions = new AgentSessionStore(fileStore, false);
		const busy = await sessions.restoreFromClient({ id, title: "", events });
		busy.processing = true;

		const idleIds: string[] = [];
		for (let i = 0; i < 1000; i++) {
			const idleId = `session-00000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`;
			idleIds.push(idleId);
			await sessions.restoreFromClient({ id: idleId, title: "", events: makeSession(idleId, 10 + i).events });
		}

		expect(sessions.get(id)).toBe(busy);
		expect(idleIds.every((idleId) => sessions.get(idleId))).toBe(true);
	});

	test("refuses to restore into a persistent store", async () => {
		const sessions = new AgentSessionStore(fileStore, true);

		expect(await sessions.restoreFromClient({ id, title: "", events })).toBeUndefined();
	});
});

describe("interrupted session after reload", () => {
	let sessions: AgentSessionStore;

	beforeEach(async () => {
		jest.clearAllMocks();
		mockedMaxStoredSessions = 50;
		fileStore.listDir = jest.fn().mockResolvedValue([]);
		fileStore.writeJsonFile = jest.fn().mockResolvedValue(undefined);
		fileStore.deletePath = jest.fn().mockResolvedValue(undefined);
		sessions = new AgentSessionStore(fileStore, true);
		await sessions.load();
	});

	test("load persists a processing session as cancelled", async () => {
		const interrupted = { ...makeSession("busy", 1), processing: true };
		fileStore.listDir = jest.fn().mockResolvedValue(["busy"]);
		fileStore.readJsonFile = jest.fn().mockResolvedValue(interrupted);

		await sessions.load();
		const loaded = await sessions.list();

		expect(loaded).toHaveLength(1);
		expect(loaded[0].processing).toBe(false);
		expect(loaded[0].events.at(-1)).toMatchObject({
			type: "turn_finished",
			turnId: "turn-busy",
			status: "cancelled",
		});
		expect(fileStore.writeJsonFile).toHaveBeenCalledWith(
			"sessions/busy/session.json",
			expect.objectContaining({ processing: false }),
		);
	});

	test("cancel stops a processing session without a live controller", async () => {
		const session = await sessions.create();
		session.processing = true;
		session.events = [{ type: "user_message", turnId: "turn-1", ts: 1, content: "hi" }];

		expect(await sessions.cancel(session.id)).toBe(true);
		expect(session.processing).toBe(false);
		expect(session.events.at(-1)).toMatchObject({
			type: "turn_finished",
			turnId: "turn-1",
			status: "cancelled",
		});
	});
});

describe("rename", () => {
	let sessions: AgentSessionStore;

	beforeEach(async () => {
		jest.clearAllMocks();
		mockedMaxStoredSessions = 50;
		fileStore.listDir = jest.fn().mockResolvedValue(["chat"]);
		fileStore.readJsonFile = jest.fn().mockResolvedValue(makeSession("chat", 1));
		fileStore.writeJsonFile = jest.fn().mockResolvedValue(undefined);
		sessions = new AgentSessionStore(fileStore, true);
		await sessions.load();
	});

	test("saves the new title and marks it as set by the user", async () => {
		expect(await sessions.rename("chat", "My chat")).toBe(true);

		const session = sessions.get("chat");
		expect(session?.title).toBe("My chat");
		expect(session?.titleManuallySet).toBe(true);
		expect(fileStore.writeJsonFile).toHaveBeenCalledWith(
			"sessions/chat/session.json",
			expect.objectContaining({ title: "My chat", titleManuallySet: true }),
		);
	});

	test("does nothing for an unknown session", async () => {
		expect(await sessions.rename("missing", "My chat")).toBe(false);
		expect(fileStore.writeJsonFile).not.toHaveBeenCalled();
	});

	test("keeps the current title when the new title is empty", async () => {
		expect(await sessions.rename("chat", "   ")).toBe(true);

		const session = sessions.get("chat");
		expect(session?.title).toBe("chat");
		expect(session?.titleManuallySet).toBe(false);
		expect(fileStore.writeJsonFile).not.toHaveBeenCalled();
	});
});

describe("browserAllowed", () => {
	let sessions: AgentSessionStore;

	beforeEach(async () => {
		jest.clearAllMocks();
		mockedMaxStoredSessions = 50;
		fileStore.listDir = jest.fn().mockResolvedValue([]);
		fileStore.writeJsonFile = jest.fn().mockResolvedValue(undefined);
		sessions = new AgentSessionStore(fileStore, true);
		await sessions.load();
	});

	const createSession = async (now: number) => {
		jest.useFakeTimers({ now });
		return sessions.create();
	};

	const toggle = async (session: AgentSession, allowed: boolean, now: number) => {
		jest.useFakeTimers({ now });
		await sessions.setBrowserAllowed(session.id, allowed);
	};

	afterEach(() => jest.useRealTimers());

	test("is off before the user ever turns it on", async () => {
		const first = await createSession(1);
		const second = await createSession(2);

		expect(sessions.resolveBrowserAllowed(first)).toBe(false);
		expect(sessions.resolveBrowserAllowed(second)).toBe(false);
	});

	test("keeps each chat in the state the user left it", async () => {
		const first = await createSession(1);
		const second = await createSession(2);
		await toggle(first, true, 10);
		await toggle(second, false, 20);

		expect(sessions.resolveBrowserAllowed(first)).toBe(true);
		expect(sessions.resolveBrowserAllowed(second)).toBe(false);
	});

	test("a new chat takes the state from the chat where it was toggled last", async () => {
		const first = await createSession(1);
		const second = await createSession(2);
		await toggle(second, true, 10);
		await toggle(first, false, 20);
		await toggle(second, true, 30);

		const fresh = await createSession(40);

		expect(sessions.resolveBrowserAllowed(fresh)).toBe(true);
	});

	test("an untouched empty chat follows the latest toggle in another chat", async () => {
		const empty = await createSession(1);
		const other = await createSession(2);
		await toggle(other, true, 10);

		expect(sessions.resolveBrowserAllowed(empty)).toBe(true);
	});

	test("persists the toggle with the session", async () => {
		const session = await createSession(1);
		await toggle(session, true, 10);

		expect(fileStore.writeJsonFile).toHaveBeenLastCalledWith(
			`sessions/${session.id}/session.json`,
			expect.objectContaining({ browserAllowed: true, browserAllowedChangedAt: 10 }),
		);
	});
});

describe("parseClientSessionSnapshot", () => {
	const id = "session-123e4567-e89b-42d3-a456-426614174000";
	const userMessage = { type: "user_message", turnId: "t1", ts: 1, content: "hi" };

	test("is absent when the client sent no events", () => {
		expect(parseClientSessionSnapshot(id, undefined)).toBeUndefined();
		expect(parseClientSessionSnapshot(id, { title: "x" })).toBeUndefined();
	});

	test("keeps only events with a type, a turn and a timestamp", () => {
		const snapshot = parseClientSessionSnapshot(id, {
			title: "t",
			events: [userMessage, { turnId: "t1", ts: 2 }, { type: "tool_result", ts: 3 }, null],
		});

		expect(snapshot).toEqual({ id, title: "t", events: [userMessage] });
	});

	test("refuses a history larger than the model context window", () => {
		const content = "x".repeat(agentLlmConfig.contextWindowTokens * 3);

		expect(() => parseClientSessionSnapshot(id, { events: [{ ...userMessage, content }] })).toThrow(
			"client_session_too_large",
		);
	});
});

describe("draft", () => {
	const attachment = {
		originalFilename: "a.m4a",
		storagePath: "sessions/s/files/a.m4a",
		size: 3,
		mime: "audio/x-m4a",
	};
	const legacyAttachment = { name: "b.m4a", mime: "audio/x-m4a", size: 3, content: "AAAA" };
	const quote = { text: "fragment" };

	beforeEach(() => {
		jest.clearAllMocks();
	});

	test("drops attachments stored inline in a draft and rewrites it without them", async () => {
		const sessions = new AgentSessionStore(fileStore, true);
		fileStore.readJsonFile = jest.fn().mockResolvedValue({
			text: "транскрибируй",
			selectedSkillName: "skill",
			updatedAt: 1,
			attachments: [legacyAttachment, attachment],
			quote,
		});

		const draft = await sessions.loadDraft("s");

		const expected = {
			text: "транскрибируй",
			selectedSkillName: "skill",
			updatedAt: 1,
			attachments: [attachment],
			quote,
		};
		expect(draft).toEqual(expected);
		expect(fileStore.writeJsonFile).toHaveBeenCalledWith("sessions/s/draft.json", expected);
	});

	test("leaves a draft without inline attachments untouched on disk", async () => {
		const sessions = new AgentSessionStore(fileStore, true);
		const stored = { text: "hi", selectedSkillName: null, updatedAt: 1, attachments: [attachment] };
		fileStore.readJsonFile = jest.fn().mockResolvedValue(stored);

		expect(await sessions.loadDraft("s")).toEqual(stored);
		expect(fileStore.writeJsonFile).not.toHaveBeenCalled();
	});

	test("persists a draft that contains only a quote", async () => {
		const sessions = new AgentSessionStore(fileStore, true);
		const articleQuote = { text: "selected fragment", catalogName: "docs", itemPath: "article.md" };
		const draft = { text: "", selectedSkillName: null, updatedAt: 1, attachments: [], quote: articleQuote };

		await sessions.saveDraft("s", draft);

		expect(fileStore.writeJsonFile).toHaveBeenCalledWith("sessions/s/draft.json", draft);
		expect(fileStore.deletePath).not.toHaveBeenCalled();
	});

	test("deletes draft file when text, skill, attachments, and quote are all empty", async () => {
		const sessions = new AgentSessionStore(fileStore, true);

		await sessions.saveDraft("s", {
			text: "   ",
			selectedSkillName: null,
			updatedAt: 1,
			attachments: [],
			quote: null,
		});

		expect(fileStore.deletePath).toHaveBeenCalledWith("sessions/s/draft.json");
		expect(fileStore.writeJsonFile).not.toHaveBeenCalled();
	});
});
