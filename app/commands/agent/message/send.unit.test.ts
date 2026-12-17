import "@core/utils/asyncUtils";
import { AgentAttachmentStore, type StoredAttachment } from "@ext/agent/core/attachmentStore";
import { AgentSession, type QueuedAgentMessage } from "@ext/agent/core/session";
import messageSend from "./send";

jest.mock("@ext/agent/core/agentMode", () => ({ getAgentMode: () => "full" }));
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "tauri",
}));

const createFileStore = () => {
	const files = new Map<string, Buffer>();
	return {
		writeFile: async (path: string, content: Buffer) => void files.set(path, content),
		readBinary: async (path: string) => files.get(path) ?? null,
		exists: async (path: string) => files.has(path),
	};
};

describe("agent/message/send", () => {
	describe("moving a queued message to a new chat", () => {
		const setup = async () => {
			const attachments = new AgentAttachmentStore(createFileStore() as never);
			const source = new AgentSession("source", "Source chat");
			source.processing = true;
			const [attachment] = await attachments.put(source.id, [
				{ name: "voice.webm", mime: "audio/webm", size: 3, content: Uint8Array.from([1, 2, 3]) },
			]);
			const voice = { transcript: "Hello", transcriptInMessage: false, peaks: [1], duration: 2 };
			const message = {
				id: "queued-1",
				text: "",
				attachments: [{ ...attachment, handle: "source-file", voice }],
				quote: { text: "Quoted" },
				useSkill: "Review",
				useSkillWorkspaceId: "workspace",
				openCatalogName: "docs",
				openItemPath: "intro.md",
				pushed: true,
				ts: 1,
			} as QueuedAgentMessage;
			const other = { ...message, id: "queued-2", pushed: false };
			source.queue = [message, other];

			const submitUserMessage = jest.fn().mockResolvedValue({ queued: false });
			const create = jest.fn().mockResolvedValue({
				id: "target",
				fileHandles: { attach: (file: StoredAttachment) => ({ ...file, handle: "target-file" }) },
				submitUserMessage,
				toSnapshot: () => ({ id: "target" }),
			});
			const deleteSession = jest.fn();
			Reflect.set(messageSend, "_app", {
				agentManager: {
					sessions: { get: () => source, create, delete: deleteSession },
					attachments,
					prepareSessionLlmClient: async () => null,
				},
			});
			const send = () =>
				messageSend.do({ sessionId: source.id, queuedMessageId: message.id, endpoint: {} } as never);
			return { source, message, other, submitUserMessage, create, deleteSession, send, attachments, voice };
		};

		test("submits once to a new session and copies an attachment-only message", async () => {
			const { source, other, send, create, submitUserMessage, attachments, voice } = await setup();
			const moved = send();
			await expect(send()).resolves.toEqual({ sessionId: source.id });
			await expect(moved).resolves.toEqual({ sessionId: "target", movedSession: { id: "target" } });

			expect(create).toHaveBeenCalledTimes(1);
			expect(source.queue).toEqual([other]);
			expect(submitUserMessage).toHaveBeenCalledTimes(1);
			const input = submitUserMessage.mock.calls[0][0];
			expect(input).toMatchObject({
				text: "",
				attachments: [{ originalFilename: "voice.webm", handle: "target-file", voice }],
				quote: { text: "Quoted" },
				useSkill: "Review",
				useSkillWorkspaceId: "workspace",
				openCatalogName: "docs",
				openItemPath: "intro.md",
			});
			const file = await attachments.read("target", input.attachments[0].storagePath);
			expect(file?.bytes).toEqual(Uint8Array.from([1, 2, 3]));
		});

		test("restores the original queue if sending fails", async () => {
			const { source, message, other, send, submitUserMessage, deleteSession } = await setup();
			submitUserMessage.mockRejectedValue(new Error("Send failed"));

			await expect(send()).rejects.toThrow("Send failed");
			expect(deleteSession).toHaveBeenCalledWith("target");
			expect(source.queue).toEqual([message, other]);
		});
	});

	test("sends an attachment without text", async () => {
		const attachment = {
			originalFilename: "a.txt",
			storagePath: "sessions/s1/files/a.txt",
			size: 3,
			mime: "text/plain",
		};
		const persistedAttachment = { ...attachment, fileHandle: "a1" };
		const submitUserMessage = jest.fn().mockResolvedValue({ queued: false });
		const clearDraft = jest.fn().mockResolvedValue(undefined);
		Reflect.set(messageSend, "_app", {
			agentManager: {
				sessions: {
					getOrRestore: async () => ({
						fileHandles: { attach: () => persistedAttachment },
						submitUserMessage,
					}),
					clearDraft,
				},
				attachments: { resolveUploaded: async () => attachment },
				prepareSessionLlmClient: async () => null,
			},
		});

		await expect(
			messageSend.do({
				ctx: null,
				sessionId: "s1",
				text: "",
				endpoint: null,
				attachments: [attachment],
			} as never),
		).resolves.toEqual({ sessionId: "s1" });
		expect(submitUserMessage).toHaveBeenCalledTimes(1);
		expect(submitUserMessage.mock.calls[0][0]).toMatchObject({ text: "", attachments: [persistedAttachment] });
		expect(clearDraft).toHaveBeenCalledWith("s1");
	});

	test("refuses an attachment that was not uploaded to this session", async () => {
		const attachments = new AgentAttachmentStore(createFileStore() as never);
		const [foreign] = await attachments.put("s2", [
			{ name: "a.txt", mime: "text/plain", size: 3, content: Uint8Array.from([1, 2, 3]) },
		]);
		const submitUserMessage = jest.fn();
		Reflect.set(messageSend, "_app", {
			agentManager: {
				sessions: {
					getOrRestore: async () => ({
						fileHandles: { attach: (stored: unknown) => stored },
						submitUserMessage,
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
		expect(submitUserMessage).not.toHaveBeenCalled();
	});

	test("answers queued when the session takes the message into its queue", async () => {
		const submitUserMessage = jest.fn().mockResolvedValue({ queued: true });
		const clearDraft = jest.fn().mockResolvedValue(undefined);
		Reflect.set(messageSend, "_app", {
			agentManager: {
				sessions: {
					getOrRestore: async () => ({ fileHandles: { attach: jest.fn() }, submitUserMessage }),
					clearDraft,
				},
				attachments: new AgentAttachmentStore(createFileStore() as never),
				prepareSessionLlmClient: async () => null,
			},
		});

		await expect(
			messageSend.do({
				ctx: null,
				sessionId: "s1",
				text: "hi",
				endpoint: { kind: "direct" },
				attachments: [],
			} as never),
		).resolves.toEqual({ sessionId: "s1", queued: true });
		expect(clearDraft).toHaveBeenCalledWith("s1");
	});

	test("refuses a message without text and attachments", async () => {
		Reflect.set(messageSend, "_app", { agentManager: { sessions: { getOrRestore: async () => ({}) } } });

		await expect(
			messageSend.do({ ctx: null, sessionId: "s1", text: "  ", endpoint: null, attachments: [] } as never),
		).rejects.toThrow("empty_message");
	});

	test("accepts attachments without text", async () => {
		const attachment: StoredAttachment = {
			originalFilename: "a.m4a",
			storagePath: "sessions/s1/files/a.m4a",
			size: 3,
			mime: "audio/x-m4a",
		};
		const resolveUploaded = jest.fn().mockRejectedValue(new Error("Attachment not found: a.m4a"));
		Reflect.set(messageSend, "_app", {
			agentManager: { sessions: { getOrRestore: async () => ({}) }, attachments: { resolveUploaded } },
		});

		await expect(
			messageSend.do({
				ctx: null,
				sessionId: "s1",
				text: "",
				endpoint: null,
				attachments: [attachment],
			} as never),
		).rejects.toThrow("Attachment not found");
		expect(resolveUploaded).toHaveBeenCalledWith("s1", attachment);
	});
});
