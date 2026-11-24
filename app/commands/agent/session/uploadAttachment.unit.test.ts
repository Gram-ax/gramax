import uploadAttachment from "./uploadAttachment";

let mockAgentMode = "full";
jest.mock("@ext/agent/core/agentMode", () => ({ getAgentMode: () => mockAgentMode }));

describe("agent/session/uploadAttachment command", () => {
	beforeEach(() => {
		mockAgentMode = "full";
	});

	test("stores the raw body bytes and answers with metadata only", async () => {
		const saved = {
			originalFilename: "a.m4a",
			storagePath: "sessions/s1/files/a.m4a",
			size: 3,
			mime: "audio/x-m4a",
		};
		const put = jest.fn().mockResolvedValue([saved]);
		Reflect.set(uploadAttachment, "_app", {
			agentManager: { sessions: { get: (id: string) => (id === "s1" ? {} : undefined) }, attachments: { put } },
		});
		const data = Buffer.from([1, 2, 3]);

		const result = await uploadAttachment.do({ sessionId: "s1", name: "a.m4a", mime: "audio/x-m4a", data });

		expect(put).toHaveBeenCalledWith("s1", [{ name: "a.m4a", mime: "audio/x-m4a", size: 3, content: data }]);
		expect(result).toEqual(saved);
	});

	test("throws for an unknown session", async () => {
		Reflect.set(uploadAttachment, "_app", { agentManager: { sessions: { get: () => undefined } } });

		await expect(
			uploadAttachment.do({ sessionId: "missing", name: "a.m4a", mime: "audio/x-m4a", data: Buffer.from([1]) }),
		).rejects.toThrow("session_not_found");
	});

	test("refuses to store a file in read-only agent mode", async () => {
		mockAgentMode = "readOnly";
		const put = jest.fn();
		Reflect.set(uploadAttachment, "_app", {
			agentManager: { sessions: { get: () => ({}) }, attachments: { put } },
		});

		await expect(
			uploadAttachment.do({ sessionId: "s1", name: "a.m4a", mime: "audio/x-m4a", data: Buffer.from([1]) }),
		).rejects.toThrow("attachments_not_allowed");
		expect(put).not.toHaveBeenCalled();
	});
});
