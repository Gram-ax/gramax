import "@core/utils/asyncUtils";
import { AgentAttachmentStore } from "@ext/agent/core/attachmentStore";
import messageSend from "./send";

jest.mock("@ext/agent/core/agentMode", () => ({ getAgentMode: () => "full" }));

const createFileStore = () => {
	const files = new Map<string, Buffer>();
	return {
		writeFile: async (path: string, content: Buffer) => void files.set(path, content),
		exists: async (path: string) => files.has(path),
	};
};

describe("agent/message/send", () => {
	test("refuses an attachment that was not uploaded to this session", async () => {
		const attachments = new AgentAttachmentStore(createFileStore() as never);
		const [foreign] = await attachments.put("s2", [
			{ name: "a.txt", mime: "text/plain", size: 3, content: Uint8Array.from([1, 2, 3]) },
		]);
		const enqueueUserMessage = jest.fn();
		Reflect.set(messageSend, "_app", {
			agentManager: {
				sessions: {
					getOrRestore: async () => ({
						fileHandles: { attach: (stored: unknown) => stored },
						enqueueUserMessage,
					}),
				},
				attachments,
			},
		});

		await expect(
			messageSend.do({
				ctx: null,
				sessionId: "s1",
				text: "hi",
				endpoint: null,
				attachments: [foreign],
			} as never),
		).rejects.toThrow("Attachment not found: a.txt");
		expect(enqueueUserMessage).not.toHaveBeenCalled();
	});
});
