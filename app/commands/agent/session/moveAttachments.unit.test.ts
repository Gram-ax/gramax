import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import sessionMoveAttachments from "./moveAttachments";

jest.mock("@ext/agent/core/agentMode", () => ({ getAgentMode: () => "full" }));

const makeAttachment = (name: string, storagePath = `sessions/s1/files/id/${name}`): StoredAttachment => ({
	originalFilename: name,
	storagePath,
	size: 10,
	mime: "text/plain",
});

const setupApp = (transfer: jest.Mock, sentPaths = new Set<string>()) => {
	const fromSession = { isAttachmentSent: jest.fn((path: string) => sentPaths.has(path)) };
	const toSession = {};
	const sessions = {
		get: jest.fn((id: string) => {
			if (id === "s1") return fromSession;
			if (id === "s2") return toSession;
			return undefined;
		}),
	};
	const attachments = { transfer };
	Reflect.set(sessionMoveAttachments, "_app", { agentManager: { sessions, attachments } });
	return { fromSession, sessions, attachments };
};

describe("agent/session/moveAttachments", () => {
	test("returns moved and failed attachments on partial failure", async () => {
		const ok = makeAttachment("ok.txt");
		const missing = makeAttachment("missing.txt");
		const broken = makeAttachment("broken.txt");
		const noPath = makeAttachment("nopath.txt", "");
		const movedOk = { ...ok, storagePath: "sessions/s2/files/new/ok.txt" };

		const transfer = jest.fn(async (_from: string, _to: string, attachment: StoredAttachment) => {
			if (attachment.originalFilename === "ok.txt") return movedOk;
			if (attachment.originalFilename === "missing.txt") return null;
			throw new Error("EACCES");
		});
		setupApp(transfer);

		const result = await sessionMoveAttachments.do({
			fromSessionId: "s1",
			toSessionId: "s2",
			attachments: [ok, missing, broken, noPath],
		});

		expect(result).toEqual({
			attachments: [movedOk],
			failed: [missing, broken, noPath],
		});
	});

	test("returns all attachments in failed when every transfer fails", async () => {
		const a = makeAttachment("a.txt");
		const b = makeAttachment("b.txt");
		const transfer = jest.fn().mockRejectedValue(new Error("disk error"));
		setupApp(transfer);

		const result = await sessionMoveAttachments.do({
			fromSessionId: "s1",
			toSessionId: "s2",
			attachments: [a, b],
		});

		expect(result).toEqual({ attachments: [], failed: [a, b] });
	});

	test("returns empty failed list when source and target session are identical", async () => {
		const a = makeAttachment("a.txt");
		const transfer = jest.fn();
		setupApp(transfer);

		const result = await sessionMoveAttachments.do({
			fromSessionId: "s1",
			toSessionId: "s1",
			attachments: [a],
		});

		expect(result).toEqual({ attachments: [a], failed: [] });
		expect(transfer).not.toHaveBeenCalled();
	});
});
