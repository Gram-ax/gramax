jest.mock("../../core/agentMode", () => ({ getAgentMode: () => "full" }));

import resolveModule from "@app/resolveModule/frontend";
import { AgentFileHandler } from "../parser/agentFileHandler";
import type { ToolExecutionContext } from "../tool";
import { runMailRequest } from "./mailRequest";

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: jest.fn(),
}));

const mailFetchRejectsWith = (error: unknown) => {
	jest.mocked(resolveModule).mockReturnValue(jest.fn().mockRejectedValue(error) as never);
};

const run = () =>
	runMailRequest({ input: { url: "imaps://imap.example.com/INBOX", command: "NOOP" } } as ToolExecutionContext);

describe("runMailRequest", () => {
	test("reports the message of a plain-object rejection from the native plugin", async () => {
		mailFetchRejectsWith({ message: "LOGIN failed: invalid credentials" });

		await expect(run()).resolves.toMatchObject({
			ok: false,
			error: "Mail request failed: LOGIN failed: invalid credentials",
		});
	});

	test("reports the message of an Error rejection", async () => {
		mailFetchRejectsWith(new Error("connection refused"));

		await expect(run()).resolves.toMatchObject({ error: "Mail request failed: connection refused" });
	});

	const download = async (nativeResponse: { ok: boolean; truncated: boolean; attachmentBase64?: string }) => {
		const fileHandles = new AgentFileHandler();
		const storagePath = "sessions/s1/files/id/Отчёт.pdf";
		const put = jest
			.fn()
			.mockResolvedValue([{ originalFilename: "Отчёт.pdf", storagePath, size: 3, mime: "application/pdf" }]);
		const mailFetch = jest.fn().mockResolvedValue(nativeResponse);
		jest.mocked(resolveModule).mockReturnValue(mailFetch as never);
		const result = await runMailRequest({
			app: { agentManager: { sessions: { fileHandles: () => fileHandles }, attachments: { put } } },
			input: {
				url: "imaps://imap.example.com/INBOX",
				attachment: {
					uid: 42,
					section: "1.2",
					encoding: "base64",
					filename: "Отчёт.pdf",
					mime: "application/pdf",
				},
			},
			sessionId: "s1",
		} as unknown as ToolExecutionContext);
		return { result, put, mailFetch, fileHandles, storagePath };
	};

	test("stores original bytes and returns a session file address without exposing the payload", async () => {
		const { result, put, mailFetch, fileHandles, storagePath } = await download({
			ok: true,
			truncated: false,
			attachmentBase64: "AAH/",
		});
		expect(mailFetch).toHaveBeenCalledWith({
			url: "imaps://imap.example.com/INBOX",
			attachment: { uid: 42, section: "1.2", encoding: "base64" },
		});
		expect(put).toHaveBeenCalledWith("s1", [
			{ name: "Отчёт.pdf", mime: "application/pdf", size: 3, content: Buffer.from([0, 1, 255]) },
		]);
		expect(result.data).toEqual({
			attachmentItemPath: "@attachments/a1",
			filename: "Отчёт.pdf",
			mime: "application/pdf",
			size: 3,
		});
		expect(fileHandles.find("@attachments/a1")).toMatchObject({ kind: "attachment", storagePath });
	});

	test("does not save an incomplete IMAP attachment", async () => {
		const { result, put } = await download({ ok: false, truncated: true });
		expect(result).toMatchObject({ ok: false, error: "IMAP response was truncated" });
		expect(put).not.toHaveBeenCalled();
	});
});
