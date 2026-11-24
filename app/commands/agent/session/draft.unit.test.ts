import sessionDraft from "./draft";
import sessionSaveDraft from "./saveDraft";

const draft = { text: "hi", selectedSkillName: null, updatedAt: 0, attachments: [], quote: null };

const mockSessions = (held: boolean) => {
	const sessions = {
		get: () => (held ? {} : undefined),
		loadDraft: jest.fn().mockResolvedValue(draft),
		saveDraft: jest.fn().mockResolvedValue(undefined),
	};
	const app = { agentManager: { sessions } };
	Reflect.set(sessionDraft, "_app", app);
	Reflect.set(sessionSaveDraft, "_app", app);
	return sessions;
};

describe("agent/session draft", () => {
	test("a session the server no longer holds has no draft, not an error", async () => {
		const sessions = mockSessions(false);

		await expect(sessionDraft.do({ sessionId: "gone" })).resolves.toBeNull();
		expect(sessions.loadDraft).not.toHaveBeenCalled();
	});

	test("a draft of a session the server no longer holds is dropped, not an error", async () => {
		const sessions = mockSessions(false);

		await expect(sessionSaveDraft.do({ sessionId: "gone", draft })).resolves.toEqual({ ok: true });
		expect(sessions.saveDraft).not.toHaveBeenCalled();
	});

	test("a held session loads and saves its draft", async () => {
		const sessions = mockSessions(true);

		await expect(sessionDraft.do({ sessionId: "s1" })).resolves.toEqual(draft);
		await sessionSaveDraft.do({ sessionId: "s1", draft });

		expect(sessions.saveDraft).toHaveBeenCalledWith("s1", draft);
	});
});
