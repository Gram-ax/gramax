import type { SessionStatePayload } from "@ext/agent/components/types/chat";
import { keepLatestSessions, withSessionsQuotaEviction } from "./sessionsStorage";

const session = (id: string) => ({ id }) as SessionStatePayload;

const quotaExceeded = () => new DOMException("full", "QuotaExceededError");

const createStorage = (maxChars: number) => {
	const items = new Map<string, string>();
	return {
		items,
		storage: {
			getItem: (name: string) => items.get(name) ?? null,
			removeItem: (name: string) => items.delete(name),
			setItem: (name: string, value: string) => {
				if (value.length > maxChars) throw quotaExceeded();
				items.set(name, value);
			},
		} as unknown as Storage,
	};
};

const persisted = (sessions: SessionStatePayload[], activeSessionId: string | null) =>
	JSON.stringify({ state: { activeSessionId, sessions }, version: 1 });

const storedIds = (items: Map<string, string>) =>
	(JSON.parse(items.get("agent-state")) as { state: { sessions: SessionStatePayload[] } }).state.sessions.map(
		(s) => s.id,
	);

describe("keepLatestSessions", () => {
	const sessions = Array.from({ length: 25 }, (_, i) => session(`s${i}`));

	test("keeps the 20 most recently updated sessions", () => {
		expect(keepLatestSessions(sessions, "s24").map((s) => s.id)).toEqual(sessions.slice(5).map((s) => s.id));
	});

	test("keeps the active session even when it is older", () => {
		const kept = keepLatestSessions(sessions, "s0").map((s) => s.id);
		expect(kept).toHaveLength(20);
		expect(kept[0]).toBe("s0");
		expect(kept).not.toContain("s5");
	});
});

describe("withSessionsQuotaEviction", () => {
	test("writes the value as is while it fits", () => {
		const { items, storage } = createStorage(10_000);
		withSessionsQuotaEviction(storage).setItem("agent-state", persisted([session("a"), session("b")], "b"));
		expect(storedIds(items)).toEqual(["a", "b"]);
	});

	test("drops the oldest inactive sessions until the value fits", () => {
		const value = persisted([session("active"), session("old"), session("new")], "active");
		const { items, storage } = createStorage(value.length - 1);
		withSessionsQuotaEviction(storage).setItem("agent-state", value);
		expect(storedIds(items)).toEqual(["active", "new"]);
	});

	test("drops every session when even the active one does not fit", () => {
		const value = persisted([session("active")], "active");
		const { items, storage } = createStorage(value.length - 1);
		withSessionsQuotaEviction(storage).setItem("agent-state", value);
		expect(storedIds(items)).toEqual([]);
	});

	test("rethrows errors other than the quota", () => {
		const storage = {
			setItem: () => {
				throw new Error("broken");
			},
		} as unknown as Storage;
		expect(() => withSessionsQuotaEviction(storage).setItem("agent-state", persisted([], null))).toThrow("broken");
	});
});
