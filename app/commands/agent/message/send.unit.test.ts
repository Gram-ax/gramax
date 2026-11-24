import messageSend from "./send";

jest.mock("@ext/agent/core/agentMode", () => ({ getAgentMode: () => "full" }));

const attachment = { originalFilename: "a.m4a", storagePath: "sessions/s1/files/a.m4a", size: 3, mime: "audio/x-m4a" };

describe("agent/message/send", () => {
	test("refuses an attachment that was not uploaded to this session", async () => {
		const put = jest.fn();
		Reflect.set(messageSend, "_app", {
			agentManager: {
				sessions: { getOrRestore: async () => ({}) },
				attachments: {
					put,
					resolveUploaded: jest.fn().mockRejectedValue(new Error("Attachment not found: a.m4a")),
				},
			},
		});

		await expect(
			messageSend.do({
				ctx: null,
				sessionId: "s1",
				text: "hi",
				endpoint: null,
				attachments: [attachment],
			} as never),
		).rejects.toThrow("Attachment not found");
		expect(put).not.toHaveBeenCalled();
	});
});
